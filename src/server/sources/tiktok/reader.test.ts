import { describe, expect, it } from "vitest";
import { adsFixture } from "../../connectors/ads/test-fixtures";
import { ModuleDisabledError } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { AuthExpiredError, DayBasisChangedError, IncompleteReportError } from "../../connectors/source-reader";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { seedAdsSite } from "../ads/test-helpers";
import { createTikTokReader } from "./reader";

closeDatabasesAfterAll();

const RUTA = "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/";
const AHORA = new Date("2026-12-02T10:00:00Z");
const auth = { resolve: async () => ({ platform: "tiktok_ads" as const, accessToken: "token-tiktok-prueba" }), handleFailure: async () => undefined };

async function montar(respuesta: (n: number) => { status?: number; body: string }, opciones: { modulo?: boolean } = {}) {
  const s = await seedAdsSite("tiktok_ads", { externalId: "7000000000001", ...opciones });
  let n = 0;
  const rec = createRecordingTransport({ [RUTA]: () => respuesta(++n) });
  const lector = createTikTokReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport: rec.transport, auth, now: () => AHORA });
  return { ...s, rec, lector };
}
const paginas = (n: number) => ({ body: adsFixture(n === 1 ? "tiktok/informe-pagina-1.json" : "tiktok/informe-pagina-2.json") });

describe("lector de TikTok Ads", () => {
  it("recorre las páginas del informe, guarda campañas y no escribe valor de conversiones", async () => {
    const s = await montar(paginas);
    const filas = await s.lector.readDay(s.alcance, "2026-11-29");
    const ids = new Set(filas.map((f) => f.dimensionValue));
    expect(ids.size).toBe(2);
    expect(filas.find((f) => f.dimensionValue === "7001" && f.metric === "gasto")?.value).toBe(18.75);
    expect(filas.find((f) => f.dimensionValue === "7001" && f.metric === "conversiones")?.value).toBe(2);
    expect(filas.some((f) => f.metric === "valor_conversiones")).toBe(false);
    expect(filas.every((f) => f.source === "tiktok_ads" && f.date === "2026-11-29")).toBe(true);
    expect(s.rec.count()).toBe(2);
    const url = new URL(s.rec.calls[0]!.url);
    expect(url.searchParams.get("data_level")).toBe("AUCTION_CAMPAIGN");
    expect(url.searchParams.get("start_date")).toBe("2026-11-29");
    expect(JSON.stringify(s.rec.calls.map((c) => c.url))).not.toContain("token-tiktok-prueba");
  });

  it("si tras el máximo de páginas aún quedan más, falla y no guarda el día", async () => {
    const cuerpo = JSON.parse(adsFixture("tiktok/informe-pagina-1.json")) as { data: { page_info: { total_page: number } } };
    cuerpo.data.page_info = { total_page: 999 };
    const s = await montar(() => ({ body: JSON.stringify(cuerpo) }));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(IncompleteReportError);
    expect(await s.data.adCampaigns.listForAccount(s.cuenta.id)).toHaveLength(0);
  });

  it("un error con HTTP 200 y código de token caducado es AuthExpired", async () => {
    const s = await montar(() => ({ body: adsFixture("tiktok/error-token-caducado.json") }));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("no mezcla bases de día y con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar(paginas);
    await s.data.connections.link({ siteId: s.site.id, source: "tiktok_ads", providerAccountId: s.conexion.providerAccountId!, resourceId: "7000000000001", resourceLabel: "C", resourceMeta: {}, dayBasis: "ads:America/Los_Angeles:EUR" });
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(DayBasisChangedError);
    const apagado = await montar(paginas, { modulo: false });
    await expect(apagado.lector.readDay(apagado.alcance, "2026-11-29")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(apagado.rec.count()).toBe(0);
  });
});
