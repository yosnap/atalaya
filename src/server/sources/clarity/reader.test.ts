import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { AuthExpiredError, DailyBudgetExhaustedError, NotFoundError, TransientError } from "../../connectors/source-reader";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { createClarityReader } from "./reader";
import dia from "./fixtures/dia.json";

closeDatabasesAfterAll();

const TOKEN = "eyJcanarioClarityAAAA.eyJcanarioClarityBBBB.firmaCanario";
const AHORA = new Date("2026-12-01T10:00:00Z");
const AYER = "2026-11-30";
const ok = (cuerpo: unknown): ConnectorResponse => ({ status: 200, headers: {}, body: JSON.stringify(cuerpo) });

async function montar(ahora = AHORA) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const con = await s.data.connections.linkWithCredentials({
    siteId: s.site.id, source: "clarity", credentials: TOKEN, resourceId: "abc123xyz9", resourceLabel: "Proyecto abc123xyz9", resourceMeta: {}, dayBasis: "clarity:UTC",
  });
  const llamadas: ConnectorRequest[] = [];
  let responder: () => ConnectorResponse = () => ok(dia);
  const transport = async (p: ConnectorRequest) => {
    llamadas.push(p);
    return responder();
  };
  const lector = createClarityReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport, now: () => ahora });
  const alcance = { workspaceId: s.workspaceId, siteId: s.site.id, connectionId: con.id };
  return { ...s, lector, alcance, llamadas, responder: (f: typeof responder) => (responder = f) };
}

const valor = (filas: { metric: string; dimensionValue?: string; value: number }[], m: string, v = "") =>
  filas.find((f) => f.metric === m && (f.dimensionValue ?? "") === v)?.value;

describe("lector de Clarity", () => {
  it("devuelve señales de frustración por página y dispositivo, con totales, y es idempotente", async () => {
    const s = await montar();
    const filas = await s.lector.readDay(s.alcance, AYER);
    expect(valor(filas, "clics_muertos")).toBe(68);
    expect(valor(filas, "clics_rabia")).toBe(9);
    expect(valor(filas, "vueltas_atras_rapidas")).toBe(18);
    expect(valor(filas, "sesiones")).toBe(1500);
    expect(valor(filas, "clics_muertos", "PC|https://ejemplo.com/")).toBe(50);
    expect(valor(filas, "scroll_medio", "Mobile|https://ejemplo.com/")).toBe(48.2);
    expect(valor(filas, "scroll_medio")).toBeUndefined();
    expect(filas.every((f) => f.module === "analiticas" && f.source === "clarity" && f.date === AYER)).toBe(true);
    expect(await s.lector.readDay(s.alcance, AYER)).toEqual(filas);
  });

  it("pide una sola vez la ventana de 24 h por página y dispositivo con el token", async () => {
    const s = await montar();
    await s.lector.readDay(s.alcance, AYER);
    expect(s.llamadas).toHaveLength(1);
    const p = s.llamadas[0]!;
    expect(p.url).toBe("https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=1&dimension1=URL&dimension2=Device");
    expect(p.headers?.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("la fecha asignada sale del reloj: solo se acepta el día UTC anterior y no hay historial", async () => {
    const s = await montar();
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(NotFoundError);
    await expect(s.lector.readDay(s.alcance, "2026-12-01")).rejects.toBeInstanceOf(NotFoundError);
    expect(s.llamadas).toHaveLength(0);
    const t = await montar(new Date("2026-12-02T00:30:00Z"));
    await expect(t.lector.readDay(t.alcance, AYER)).rejects.toBeInstanceOf(NotFoundError);
    const filas = await t.lector.readDay(t.alcance, "2026-12-01");
    expect(filas.every((f) => f.date === "2026-12-01")).toBe(true);
  });

  it("una respuesta sin métricas conocidas lanza error en vez de devolver un día vacío", async () => {
    const s = await montar();
    s.responder(() => ok([]));
    await expect(s.lector.readDay(s.alcance, AYER)).rejects.toBeInstanceOf(TransientError);
    s.responder(() => ok([{ metricName: "Otra", information: [] }]));
    await expect(s.lector.readDay(s.alcance, AYER)).rejects.toBeInstanceOf(TransientError);
  });

  it("un token inválido no filtra el valor y el límite diario de Clarity no se reintenta", async () => {
    const s = await montar();
    s.responder(() => ({ status: 401, headers: {}, body: TOKEN }));
    const e = await s.lector.readDay(s.alcance, AYER).catch((x: Error) => x);
    expect(e).toBeInstanceOf(AuthExpiredError);
    expect((e as Error).message).not.toContain(TOKEN);
    s.responder(() => ({ status: 429, headers: {}, body: "Exceeded daily limit" }));
    await expect(s.lector.readDay(s.alcance, AYER)).rejects.toBeInstanceOf(DailyBudgetExhaustedError);
  });

  it("con el presupuesto de intentos del proyecto agotado no sale ninguna petición, ni siquiera de otra web", async () => {
    const s = await montar();
    const otra = await s.data.sites.create({ name: "Otra", domain: "otra.example.com" });
    await s.data.modules.setForSite(otra.id, "analiticas", true);
    await s.data.connections.linkWithCredentials({ siteId: otra.id, source: "clarity", credentials: TOKEN, resourceId: "abc123xyz9", resourceLabel: "P", resourceMeta: {}, dayBasis: "clarity:UTC" });
    for (const [site, dias] of [[s.site.id, 5], [otra.id, 4]] as const) {
      const jobs = forWorkspace(workerDb(), s.workspaceId).syncJobs;
      const job = await jobs.create({ siteId: site, source: "clarity", kind: "foto", rangeFrom: AYER, rangeTo: AYER });
      for (let i = 0; i < dias; i++) await jobs.markStarted(job.id);
    }
    await expect(s.lector.readDay(s.alcance, AYER)).rejects.toBeInstanceOf(DailyBudgetExhaustedError);
    expect(s.llamadas).toHaveLength(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(s.lector.readDay(s.alcance, AYER)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });

  it("la foto del día es única: repetir el registro devuelve el mismo", async () => {
    const s = await montar();
    const jobs = forWorkspace(workerDb(), s.workspaceId).syncJobs;
    const a = await jobs.create({ siteId: s.site.id, source: "clarity", kind: "foto", rangeFrom: AYER, rangeTo: AYER });
    const b = await jobs.create({ siteId: s.site.id, source: "clarity", kind: "foto", rangeFrom: AYER, rangeTo: AYER });
    expect(b.id).toBe(a.id);
  });
});
