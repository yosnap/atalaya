import { describe, expect, it } from "vitest";
import { adsFixture } from "../connectors/ads/test-fixtures";
import { createRecordingTransport } from "../connectors/recording-transport";
import { createGoogleAdsReader } from "../sources/google-ads/reader";
import { createMetaReader } from "../sources/meta/reader";
import { createTikTokReader } from "../sources/tiktok/reader";
import { seedAdsSite } from "../sources/ads/test-helpers";
import { closeDatabasesAfterAll } from "../db/test/helpers";
import type { JobContext } from "../worker/jobs";
import { buildJobContext } from "../worker/test/helpers";
import type { SyncEnqueuePayload } from "./collect";
import { runDailyReads } from "./daily";
import { runSourceSync } from "./engine";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-02T10:00:00Z");
const accesos = {
  google_ads: { resolve: async () => ({ platform: "google_ads" as const, accessToken: "token-google-prueba", developerToken: "token-desarrollador-prueba" }), handleFailure: async () => undefined },
  meta_ads: { resolve: async () => ({ platform: "meta_ads" as const, accessToken: "token-meta-prueba" }), handleFailure: async () => undefined },
  tiktok_ads: { resolve: async () => ({ platform: "tiktok_ads" as const, accessToken: "token-tiktok-prueba" }), handleFailure: async () => undefined },
};

/** Una web con las tres plataformas: Google en Los Ángeles y dólares, Meta y TikTok en euros. */
async function montar(opciones: { metaFalla?: boolean; modulo?: boolean } = {}) {
  const modulo = opciones.modulo === undefined ? {} : { modulo: opciones.modulo };
  const google = await seedAdsSite("google_ads", { externalId: "1234567890", currency: "USD", timeZone: "America/Los_Angeles", ...modulo });
  const meta = await seedAdsSite("meta_ads", { externalId: "act_1234567890", sobre: google, ...modulo });
  const tiktok = await seedAdsSite("tiktok_ads", { externalId: "7000000000001", sobre: google, ...modulo });
  const rec = createRecordingTransport({
    "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream": (p) => ({ body: String(p.body).includes("FROM customer") ? adsFixture("google-ads/cuenta.json").replace("EUR", "USD").replace("Europe/Madrid", "America/Los_Angeles") : adsFixture("google-ads/informe-campanas.json") }),
    "GET graph.facebook.com/v26.0/act_1234567890/insights": () => (opciones.metaFalla ? { status: 400, body: adsFixture("meta/error-token-caducado.json") } : { body: adsFixture("meta/insights-pagina-2.json") }),
    "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/": () => ({ body: adsFixture("tiktok/informe-pagina-2.json") }),
  });
  const base = buildJobContext();
  const lectura = { db: base.contexto.db, getData: base.contexto.getData, transport: rec.transport, now: () => AHORA };
  const lectores = [createGoogleAdsReader({ ...lectura, auth: accesos.google_ads }), createMetaReader({ ...lectura, auth: accesos.meta_ads }), createTikTokReader({ ...lectura, auth: accesos.tiktok_ads })];
  const contexto: JobContext = { ...base.contexto, readers: new Map(lectores.map((l) => [l.source, l])) };
  return { s: google, meta, tiktok, rec, contexto };
}

async function leer(contexto: JobContext, workspaceId: string, siteId: string, source: string) {
  const data = contexto.getData(workspaceId);
  const registro = await data.syncJobs.create({ siteId, source: source as "ga4", kind: "diaria", rangeFrom: "2026-11-29", rangeTo: "2026-11-29" });
  await runSourceSync({ workspaceId, siteId, source: source as "ga4", kind: "diaria", rangeFrom: "2026-11-29", rangeTo: "2026-11-29", syncJobId: registro.id }, contexto);
  return (await data.syncJobs.get(registro.id))!;
}

describe("lectura diaria de campañas", () => {
  it("dos ejecuciones seguidas no duplican las filas y el fallo de Meta no detiene a los demás", async () => {
    const m = await montar({ metaFalla: true });
    const ids = { w: m.s.workspaceId, site: m.s.site.id };
    const primera = [await leer(m.contexto, ids.w, ids.site, "google_ads"), await leer(m.contexto, ids.w, ids.site, "meta_ads"), await leer(m.contexto, ids.w, ids.site, "tiktok_ads")];
    expect(primera.map((r) => r.status)).toEqual(["completado", "error", "completado"]);
    const consulta = () => m.contexto.getData(ids.w).metrics.query({ siteId: ids.site, module: "campanas" });
    const tras1 = (await consulta()).rows.length;
    expect(tras1).toBeGreaterThan(0);
    await leer(m.contexto, ids.w, ids.site, "google_ads");
    await leer(m.contexto, ids.w, ids.site, "tiktok_ads");
    expect((await consulta()).rows.length).toBe(tras1);
  });

  it("la cuenta de Los Ángeles se lee con su propio día y moneda", async () => {
    const m = await montar();
    const conexion = (await m.contexto.getData(m.s.workspaceId).connections.list(m.s.site.id)).find((c) => c.source === "google_ads");
    expect(conexion?.dayBasis).toBe("ads:America/Los_Angeles:USD");
    expect((await leer(m.contexto, m.s.workspaceId, m.s.site.id, "google_ads")).status).toBe("completado");
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const m = await montar({ modulo: false });
    for (const fuente of ["google_ads", "meta_ads", "tiktok_ads"]) expect((await leer(m.contexto, m.s.workspaceId, m.s.site.id, fuente)).status).toBe("error");
    expect(m.rec.count()).toBe(0);
  });

  it("la lectura diaria encola las tres plataformas con 7 días de relectura y los tipos de cambio una vez", async () => {
    const m = await montar();
    const encoladas: SyncEnqueuePayload[] = [];
    await runDailyReads(m.s.workspaceId, m.contexto, async (carga) => void encoladas.push(carga), AHORA);
    const porFuente = new Map(encoladas.map((e) => [e.source, e]));
    expect(porFuente.get("google_ads")).toMatchObject({ kind: "diaria", rangeFrom: "2026-11-25", rangeTo: "2026-12-01" });
    expect(porFuente.get("meta_ads")).toMatchObject({ rangeFrom: "2026-11-25", rangeTo: "2026-12-01" });
    expect(porFuente.get("tiktok_ads")).toMatchObject({ rangeFrom: "2026-11-25", rangeTo: "2026-12-01" });
    expect(encoladas.filter((e) => e.source === "tipos_cambio")).toHaveLength(1);
  });
});
