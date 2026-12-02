import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { ApiDisabledError, AuthExpiredError, DayBasisChangedError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { createGa4Reader } from "./reader";
import totales from "./fixtures/totales.json";
import dispositivo from "./fixtures/dispositivo.json";

closeDatabasesAfterAll();

const CANARIO = "Bearer ya29.CANARIO-GA4";
const AHORA = new Date("2026-12-01T10:00:00Z");

const ok = (cuerpo: object): ConnectorResponse => ({ status: 200, headers: {}, body: JSON.stringify(cuerpo) });
const vacio = { rows: [], rowCount: 0, metadata: { timeZone: "Europe/Madrid" } };

async function montar(opciones: { dayBasis?: string | null; topN?: number } = {}) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "a@b.c", accountEmail: "a@b.c", scopesGranted: [], credentials: "{}" });
  const con = await s.data.connections.link({
    siteId: s.site.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "123456", resourceLabel: "P", resourceMeta: {},
    dayBasis: opciones.dayBasis === undefined ? "ga4:Europe/Madrid" : opciones.dayBasis,
  });
  const llamadas: ConnectorRequest[] = [];
  let responder: (cuerpo: { dimensions?: { name: string }[] }, n: number) => ConnectorResponse = () => ok(totales);
  const transport = async (p: ConnectorRequest) => {
    llamadas.push(p);
    return responder(JSON.parse(p.body ?? "{}"), llamadas.length);
  };
  const esperas: number[] = [];
  const lector = createGa4Reader({
    db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport,
    tokens: { getAuthorization: async () => CANARIO }, topN: opciones.topN, now: () => AHORA,
    sleep: async (ms) => void esperas.push(ms),
  });
  const alcance = { workspaceId: s.workspaceId, siteId: s.site.id, connectionId: con.id };
  return { ...s, lector, alcance, llamadas, esperas, responder: (f: typeof responder) => (responder = f) };
}

const porDimension = (cuerpo: { dimensions?: { name: string }[] }) => (cuerpo.dimensions?.[0]?.name === "deviceCategory" ? ok(dispositivo) : cuerpo.dimensions ? ok({ ...vacio, rows: [], metadata: { timeZone: "Europe/Madrid" } }) : ok(totales));

describe("lector de GA4", () => {
  it("lee las páginas de entrada del canal orgánico con sus conversiones", async () => {
    const s = await montar();
    const organico = { ...vacio, rows: [{ dimensionValues: [{ value: "/blog/guia" }], metricValues: [{ value: "30" }, { value: "3" }, { value: "12.5" }] }] };
    s.responder((cuerpo) => (cuerpo.dimensions?.[0]?.name === "landingPagePlusQueryString" && "dimensionFilter" in cuerpo ? ok(organico) : cuerpo.dimensions ? ok(vacio) : ok(totales)));
    const filas = await s.lector.readDay(s.alcance, "2026-11-28");
    expect(filas.filter((f) => f.dimensionKey === "pagina_entrada_organica").map((f) => [f.metric, f.dimensionValue, f.value])).toEqual([
      ["sesiones", "/blog/guia", 30], ["eventos_clave", "/blog/guia", 3], ["ingresos", "/blog/guia", 12.5],
    ]);
  });

  it("devuelve totales y desgloses con (not set) y (otros) cuando se recorta a N", async () => {
    const s = await montar({ topN: 2 });
    s.responder(porDimension);
    const filas = await s.lector.readDay(s.alcance, "2026-11-28");
    expect(filas.filter((f) => f.dimensionKey === "").map((f) => [f.metric, f.value])).toEqual([["sesiones", 100], ["usuarios", 80], ["eventos_clave", 10], ["ingresos", 250.5]]);
    const disp = filas.filter((f) => f.dimensionKey === "dispositivo");
    expect(disp.find((f) => f.metric === "sesiones" && f.dimensionValue === "(not set)")?.value).toBe(10);
    expect(disp.find((f) => f.metric === "sesiones" && f.dimensionValue === "(otros)")?.value).toBe(20);
    expect(disp.some((f) => f.metric === "usuarios" && f.dimensionValue === "(otros)")).toBe(false);
    expect(filas.every((f) => f.module === "analiticas" && f.source === "ga4" && f.date === "2026-11-28")).toBe(true);
  });

  it("es idempotente: dos lecturas dan las mismas filas y la petición lleva la autorización y el día", async () => {
    const s = await montar();
    s.responder(porDimension);
    const a = await s.lector.readDay(s.alcance, "2026-11-28");
    const b = await s.lector.readDay(s.alcance, "2026-11-28");
    expect(b).toEqual(a);
    expect(s.llamadas[0]?.headers?.authorization).toBe(CANARIO);
    expect(JSON.parse(s.llamadas[0]!.body!).dateRanges).toEqual([{ startDate: "2026-11-28", endDate: "2026-11-28" }]);
    expect(s.llamadas[0]?.url).toBe("https://analyticsdata.googleapis.com/v1beta/properties/123456:runReport");
  });

  it("un día reciente sin filas lanza error y uno antiguo sin tráfico devuelve ceros explícitos", async () => {
    const s = await montar();
    s.responder(() => ok(vacio));
    await expect(s.lector.readDay(s.alcance, "2026-11-30")).rejects.toBeInstanceOf(TransientError);
    await expect(s.lector.readDay(s.alcance, "2026-12-01")).rejects.toBeInstanceOf(TransientError);
    const filas = await s.lector.readDay(s.alcance, "2026-11-20");
    expect(filas).toHaveLength(4);
    expect(filas.every((f) => f.value === 0)).toBe(true);
  });

  it("un cambio de zona horaria corta la lectura sin mezclar bases de día", async () => {
    const s = await montar({ dayBasis: "ga4:America/New_York" });
    await expect(s.lector.readDay(s.alcance, "2026-11-28")).rejects.toBeInstanceOf(DayBasisChangedError);
    expect(s.llamadas).toHaveLength(1);
  });

  it("espera ante cuota agotada y reintenta; si no cede, lanza QuotaExceededError", async () => {
    const s = await montar();
    s.responder((c, n) => (n <= 2 ? { status: 429, headers: {}, body: '{"error":{"status":"RESOURCE_EXHAUSTED"}}' } : porDimension(c)));
    await expect(s.lector.readDay(s.alcance, "2026-11-28")).resolves.toBeTruthy();
    expect(s.esperas).toEqual([2000, 5000]);
    const t = await montar();
    t.responder(() => ({ status: 429, headers: {}, body: "{}" }));
    await expect(t.lector.readDay(t.alcance, "2026-11-28")).rejects.toBeInstanceOf(QuotaExceededError);
  });

  it("distingue un 403 de API desactivada de una autorización caducada, sin copiar el cuerpo", async () => {
    const s = await montar();
    const cuerpo = (reason: string) => JSON.stringify({ error: { code: 403, message: "CANARIO-CUERPO", status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason }] } });
    s.responder(() => ({ status: 403, headers: {}, body: cuerpo("SERVICE_DISABLED") }));
    const desactivada = await s.lector.readDay(s.alcance, "2026-11-28").catch((e: Error) => e);
    expect(desactivada).toBeInstanceOf(ApiDisabledError);
    expect((desactivada as Error).message).not.toContain("CANARIO");
    s.responder(() => ({ status: 403, headers: {}, body: cuerpo("OTRO") }));
    await expect(s.lector.readDay(s.alcance, "2026-11-28")).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(s.lector.readDay(s.alcance, "2026-11-28")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });
});
