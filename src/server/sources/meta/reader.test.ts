import { describe, expect, it } from "vitest";
import { adsFixture } from "../../connectors/ads/test-fixtures";
import { ModuleDisabledError } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { AuthExpiredError, DayBasisChangedError, IncompleteReportError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { seedAdsSite } from "../ads/test-helpers";
import { createMetaReader, metaUsage } from "./reader";

closeDatabasesAfterAll();

const RUTA = "GET graph.facebook.com/v26.0/act_1234567890/insights";
const AHORA = new Date("2026-12-02T10:00:00Z");
const auth = { resolve: async () => ({ platform: "meta_ads" as const, accessToken: "token-meta-prueba" }), handleFailure: async () => undefined };
const uso = (n: number, regain = 0) => ({ "x-business-use-case-usage": JSON.stringify({ "1234567890": [{ type: "ads_insights", call_count: n, total_cputime: 1, total_time: 1, estimated_time_to_regain_access: regain }] }) });

async function montar(respuestas: (n: number) => { status?: number; headers?: Record<string, string>; body: string }, opciones: { modulo?: boolean; timeZone?: string } = {}) {
  const s = await seedAdsSite("meta_ads", { externalId: "act_1234567890", ...opciones });
  let n = 0;
  const rec = createRecordingTransport({ [RUTA]: () => respuestas(++n) });
  const lector = createMetaReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport: rec.transport, auth, now: () => AHORA });
  return { ...s, rec, lector };
}
const paginas = (n: number, cabeceras: Record<string, string> = {}) => ({ headers: cabeceras, body: adsFixture(n === 1 ? "meta/insights-pagina-1.json" : "meta/insights-pagina-2.json") });

describe("lector de Meta Ads", () => {
  it("recorre las páginas, suma todas las acciones como conversiones y guarda las campañas nuevas", async () => {
    const s = await montar((n) => paginas(n));
    const filas = await s.lector.readDay(s.alcance, "2026-11-29");
    const de = (id: string, metric: string) => filas.find((f) => f.dimensionValue === id && f.metric === metric)?.value;
    expect(de("5001", "gasto")).toBe(25.4);
    expect(de("5001", "conversiones")).toBe(3);
    expect(de("5001", "valor_conversiones")).toBe(60);
    expect(de("5002", "conversiones")).toBe(0);
    expect(filas.every((f) => f.module === "campanas" && f.source === "meta_ads" && f.date === "2026-11-29")).toBe(true);
    expect((await s.data.adCampaigns.listForAccount(s.cuenta.id)).map((c) => [c.externalId, c.status])).toEqual([["5001", "otra"], ["5002", "otra"]]);
    expect(s.rec.count()).toBe(2);
    const primera = new URL(s.rec.calls[0]!.url);
    expect(primera.searchParams.get("level")).toBe("campaign");
    expect(primera.searchParams.get("time_increment")).toBe("1");
    expect(primera.searchParams.get("time_range")).toBe('{"since":"2026-11-29","until":"2026-11-29"}');
    expect(JSON.stringify(s.rec.calls.map((c) => c.url))).not.toContain("token-meta-prueba");
  });

  it("aplaza el día cuando el uso de cuota pasa del 75 % y no pide más páginas", async () => {
    const s = await montar((n) => paginas(n, uso(80)));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(TransientError);
    expect(s.rec.count()).toBe(1);
  });

  it("si tras el máximo de páginas aún queda siguiente, falla y no guarda el día", async () => {
    const s = await montar(() => ({ body: adsFixture("meta/insights-pagina-1.json") }));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(IncompleteReportError);
    expect(s.rec.count()).toBe(20);
    expect(await s.data.adCampaigns.listForAccount(s.cuenta.id)).toHaveLength(0);
  });

  it("trata el uso por encima del 100 % como límite alcanzado", async () => {
    const s = await montar((n) => paginas(n, uso(120)));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it("el código 190 es una credencial caducada", async () => {
    const s = await montar(() => ({ status: 400, body: adsFixture("meta/error-token-caducado.json") }));
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("no mezcla bases de día y con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar((n) => paginas(n));
    await s.data.connections.link({ siteId: s.site.id, source: "meta_ads", providerAccountId: s.conexion.providerAccountId!, resourceId: "act_1234567890", resourceLabel: "C", resourceMeta: {}, dayBasis: "ads:America/Los_Angeles:EUR" });
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(DayBasisChangedError);
    const apagado = await montar((n) => paginas(n), { modulo: false });
    await expect(apagado.lector.readDay(apagado.alcance, "2026-11-29")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(apagado.rec.count()).toBe(0);
  });

  it("lee el uso de cuota aunque la cabecera venga rota", () => {
    expect(metaUsage("no es json")).toEqual({ porcentaje: 0, regain: 0 });
    expect(metaUsage(uso(30, 5)["x-business-use-case-usage"])).toEqual({ porcentaje: 30, regain: 5 });
  });
});
