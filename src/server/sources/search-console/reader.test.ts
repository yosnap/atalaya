import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { ApiDisabledError, AuthExpiredError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { createSearchConsoleReader } from "./reader";
import totales from "./fixtures/totales.json";
import pagina from "./fixtures/pagina.json";

closeDatabasesAfterAll();

const CANARIO = "Bearer canario-gsc";
const AHORA = new Date("2026-12-01T10:00:00Z"); // 02:00 del 1 de diciembre en Pacífico
const ok = (cuerpo: object): ConnectorResponse => ({ status: 200, headers: {}, body: JSON.stringify(cuerpo) });

async function montar(opciones: { topN?: number; sitio?: string } = {}) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "a@b.c", accountEmail: "a@b.c", scopesGranted: [], credentials: "{}" });
  const con = await s.data.connections.link({
    siteId: s.site.id, source: "search_console", providerAccountId: cuenta.id, resourceId: opciones.sitio ?? "sc-domain:ejemplo.com", resourceLabel: "S", resourceMeta: {}, dayBasis: "gsc:PT",
  });
  const llamadas: ConnectorRequest[] = [];
  let responder: (cuerpo: { dimensions?: string[] }, n: number) => ConnectorResponse = () => ok(totales);
  const transport = async (p: ConnectorRequest) => {
    llamadas.push(p);
    return responder(JSON.parse(p.body ?? "{}"), llamadas.length);
  };
  const esperas: number[] = [];
  const lector = createSearchConsoleReader({
    db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport,
    tokens: { getAuthorization: async () => CANARIO }, topN: opciones.topN, now: () => AHORA, sleep: async (ms) => void esperas.push(ms),
  });
  const alcance = { workspaceId: s.workspaceId, siteId: s.site.id, connectionId: con.id };
  return { ...s, lector, alcance, llamadas, esperas, responder: (f: typeof responder) => (responder = f) };
}

const porDimension = (c: { dimensions?: string[] }) => (c.dimensions?.[0] === "page" ? ok(pagina) : c.dimensions ? ok({ rows: [] }) : ok(totales));
const valor = (filas: { metric: string; dimensionKey?: string; dimensionValue?: string; value: number }[], k: string, v: string, m: string) =>
  filas.find((f) => f.dimensionKey === k && f.dimensionValue === v && f.metric === m)?.value;

describe("lector de Search Console", () => {
  it("devuelve totales, ctr derivado y posición, y agrupa el resto en (otros) con posición ponderada", async () => {
    const s = await montar({ topN: 2 });
    s.responder(porDimension);
    const filas = await s.lector.readDay(s.alcance, "2026-11-25");
    expect(filas.filter((f) => f.dimensionKey === "").map((f) => [f.metric, f.value])).toEqual([["clics", 120], ["impresiones", 4000], ["ctr", 0.03], ["posicion", 8.5]]);
    expect(valor(filas, "pagina", "https://e.com/a", "ctr")).toBe(0.05);
    expect(valor(filas, "pagina", "(otros)", "clics")).toBe(40);
    expect(valor(filas, "pagina", "(otros)", "impresiones")).toBe(1500);
    // (8.5*4000 - (4*1000 + 10*1500)) / 1500 = 10
    expect(valor(filas, "pagina", "(otros)", "posicion")).toBeCloseTo(10, 6);
    expect(filas.every((f) => f.module === "analiticas" && f.source === "search_console" && f.date === "2026-11-25")).toBe(true);
  });

  it("es idempotente y la petición lleva autorización, día y sitio codificado", async () => {
    const s = await montar();
    s.responder(porDimension);
    const a = await s.lector.readDay(s.alcance, "2026-11-25");
    expect(await s.lector.readDay(s.alcance, "2026-11-25")).toEqual(a);
    expect(s.llamadas[0]?.headers?.authorization).toBe(CANARIO);
    expect(s.llamadas[0]?.url).toBe("https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aejemplo.com/searchAnalytics/query");
    expect(JSON.parse(s.llamadas[0]!.body!)).toMatchObject({ startDate: "2026-11-25", endDate: "2026-11-25", dataState: "final" });
  });

  it("propiedad de prefijo: la URL del sitio se codifica entera", async () => {
    const s = await montar({ sitio: "https://www.ejemplo.com/" });
    await s.lector.readDay(s.alcance, "2026-11-25").catch(() => undefined);
    expect(s.llamadas[0]?.url).toContain("/sites/https%3A%2F%2Fwww.ejemplo.com%2F/searchAnalytics/query");
  });

  it("ventana de retraso: un día reciente sin filas o el día en curso del Pacífico lanzan error; uno antiguo sin tráfico da ceros", async () => {
    const s = await montar();
    s.responder(() => ok({}));
    await expect(s.lector.readDay(s.alcance, "2026-12-01")).rejects.toBeInstanceOf(TransientError);
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(TransientError);
    await expect(s.lector.readDay(s.alcance, "2026-11-28")).resolves.toHaveLength(4);
    s.responder(porDimension);
    await expect(s.lector.readDay(s.alcance, "2026-11-30")).resolves.toBeTruthy(); // con filas, un día reciente se acepta
  });

  it("espera ante cuota agotada y reintenta; si no cede, lanza QuotaExceededError", async () => {
    const s = await montar();
    s.responder((c, n) => (n <= 2 ? { status: 429, headers: {}, body: "{}" } : porDimension(c)));
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).resolves.toBeTruthy();
    expect(s.esperas).toEqual([2000, 5000]);
    const t = await montar();
    t.responder(() => ({ status: 429, headers: {}, body: "{}" }));
    await expect(t.lector.readDay(t.alcance, "2026-11-25")).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it("distingue API desactivada de autorización caducada sin copiar el cuerpo", async () => {
    const s = await montar();
    const cuerpo = (reason: string) => JSON.stringify({ error: { code: 403, message: "CANARIO-CUERPO", details: [{ reason }] } });
    s.responder(() => ({ status: 403, headers: {}, body: cuerpo("SERVICE_DISABLED") }));
    const e = await s.lector.readDay(s.alcance, "2026-11-25").catch((x: Error) => x);
    expect(e).toBeInstanceOf(ApiDisabledError);
    expect((e as Error).message).not.toContain("CANARIO");
    s.responder(() => ({ status: 403, headers: {}, body: cuerpo("OTRO") }));
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(s.lector.readDay(s.alcance, "2026-11-25")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });
});
