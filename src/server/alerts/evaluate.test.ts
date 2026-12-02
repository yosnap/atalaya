import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace, type WorkspaceData } from "../db";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { metricDaily } from "../db/schema/core";
import { addDays } from "../../shared/sync-schema";
import { processJob, evaluarAlertasJob } from "../worker/jobs";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import { evaluateSiteAlerts, lastCompletePeriod } from "./evaluate";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-10T10:00:00Z");

async function seed() {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const worker: WorkspaceData = forWorkspace(workerDb(), s.workspaceId);
  const metricas = async (source: string, metric: string, valores: Record<string, number>) => {
    await ownerDb()
      .insert(metricDaily)
      .values(Object.entries(valores).map(([date, value]) => ({ workspaceId: s.workspaceId, siteId: s.site.id, module: "analiticas" as const, source, metric, date, value })));
  };
  const eventos = () => s.data.alerts.events.list(s.site.id);
  return { ...s, worker, metricas, eventos };
}

/** Serie de `n` días acabando en `fin`, todos con el mismo valor. */
const serie = (fin: string, n: number, valor: number): Record<string, number> => Object.fromEntries(Array.from({ length: n }, (_, i) => [addDays(fin, -i), valor]));

describe("reglas incorporadas", () => {
  it("cada web nueva nace con una regla de fuente desfasada por fuente y la de zona horaria de GA4", async () => {
    const s = await seed();
    const reglas = await s.data.alerts.rules.list(s.site.id);
    expect(reglas.map((r) => `${r.kind}:${r.source}`).sort()).toEqual(["fuente_desfasada:clarity", "fuente_desfasada:cloudflare", "fuente_desfasada:ga4", "fuente_desfasada:search_console", "zona_horaria:ga4"]);
    expect(reglas.every((r) => r.builtin)).toBe(true);
  });

  it("una incorporada se pausa pero no se archiva", async () => {
    const s = await seed();
    const [regla] = await s.data.alerts.rules.list(s.site.id);
    await expect(s.data.alerts.rules.setState(regla!.id, "archivada")).rejects.toThrow(/incorporada/);
    expect((await s.data.alerts.rules.setState(regla!.id, "pausada")).state).toBe("pausada");
  });
});

describe("aislamiento de reglas", () => {
  it("una regla que falla no impide evaluar las siguientes y el informe lo recoge", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": 500 });
    const mala = await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "mayor", threshold: 100 });
    const buena = await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "mayor", threshold: 200 });
    const real = s.worker.alerts.events.apply.bind(s.worker.alerts.events);
    const datos = {
      ...s.worker,
      alerts: { ...s.worker.alerts, events: { ...s.worker.alerts.events, apply: (id: string, entrada: Parameters<typeof real>[1]) => (id === mala.id ? Promise.reject(new Error("valores no válidos")) : real(id, entrada)) } },
    } as WorkspaceData;
    const informe = await evaluateSiteAlerts(datos, s.site.id, AHORA);
    expect(informe.find((r) => r.ruleId === mala.id)).toMatchObject({ status: "error", reason: "error_evaluacion" });
    expect(informe.find((r) => r.ruleId === buena.id)?.status).toBe("cumple");
    expect((await s.eventos()).some((e) => e.ruleId === buena.id)).toBe(true);
  });
});

describe("umbral", () => {
  it.each([
    ["mayor", 100, false],
    ["mayor", 101, true],
    ["menor", 100, false],
    ["menor", 99, true],
  ] as const)("operador %s con valor %d dispara=%s (el límite exacto no dispara)", async (operator, valor, dispara) => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": valor });
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator, threshold: 100 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    const eventos = (await s.eventos()).filter((e) => e.code.startsWith("umbral"));
    expect(eventos.length).toBe(dispara ? 1 : 0);
    if (dispara) expect(eventos[0]).toMatchObject({ code: operator === "mayor" ? "umbral_superado" : "umbral_no_alcanzado", periodEvaluated: "2026-12-09", state: "abierta", values: { valor, umbral: 100 } });
  });
});

describe("variación respecto a 7 o 28 días", () => {
  it.each([
    [150, true],
    [149, false],
  ])("subida del 50 %% con valor %d dispara=%s (el límite inclusive dispara)", async (valor, dispara) => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { ...serie("2026-12-08", 7, 100), "2026-12-09": valor });
    await s.data.alerts.rules.create({ kind: "variacion", siteId: s.site.id, source: "ga4", metric: "sesiones", direction: "sube", percent: 50, windowDays: 7 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect((await s.eventos()).filter((e) => e.code === "variacion_sube").length).toBe(dispara ? 1 : 0);
  });

  it("bajada con ventana de 28 días", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { ...serie("2026-12-08", 28, 200), "2026-12-09": 100 });
    await s.data.alerts.rules.create({ kind: "variacion", siteId: s.site.id, source: "ga4", metric: "sesiones", direction: "baja", percent: 50, windowDays: 28 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect((await s.eventos())[0]).toMatchObject({ code: "variacion_baja", values: { valor: 100, base: 200, variacion: -50, ventana: 28 } });
  });

  it("con base cero o ventana insuficiente no dispara y lo dice", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { ...serie("2026-12-08", 7, 0), "2026-12-09": 500 });
    await s.metricas("clarity", "sesiones", { "2026-12-09": 500, "2026-12-08": 10 });
    await s.data.alerts.rules.create({ kind: "variacion", siteId: s.site.id, source: "ga4", metric: "sesiones", direction: "sube", percent: 10, windowDays: 7 });
    await s.data.alerts.rules.create({ kind: "variacion", siteId: s.site.id, source: "clarity", metric: "sesiones", direction: "sube", percent: 10, windowDays: 7 });
    const informe = await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(informe.filter((r) => r.kind === "variacion").map((r) => r.reason).sort()).toEqual(["base_cero", "ventana_insuficiente"]);
    expect(await s.eventos()).toEqual([]);
  });
});

describe("ventana vacía y módulo apagado", () => {
  it("una regla sobre una ventana vacía no dispara y lo dice", async () => {
    const s = await seed();
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    const informe = await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(informe.find((r) => r.kind === "umbral")).toMatchObject({ status: "sin_datos", reason: "ventana_vacia" });
    expect(await s.eventos()).toEqual([]);
  });

  it("con el módulo apagado no se evalúa ni se dispara", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": 1 });
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    const informe = await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(informe.every((r) => r.status === "modulo_apagado")).toBe(true);
    expect(await s.eventos()).toEqual([]);
  });
});

describe("antirrebote y concurrencia", () => {
  it("solo hay evento al pasar de no cumplirse a cumplirse y se resuelve al dejar de cumplirse", async () => {
    const s = await seed();
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 50 });
    await s.metricas("ga4", "sesiones", { "2026-12-07": 10 });
    await evaluateSiteAlerts(s.worker, s.site.id, new Date("2026-12-08T10:00:00Z"));
    await s.metricas("ga4", "sesiones", { "2026-12-08": 20 });
    await evaluateSiteAlerts(s.worker, s.site.id, new Date("2026-12-09T10:00:00Z"));
    expect((await s.eventos()).length).toBe(1); // sigue cumpliéndose: no hay evento nuevo
    await s.metricas("ga4", "sesiones", { "2026-12-09": 80 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect((await s.eventos())[0]).toMatchObject({ state: "resuelta" });
    expect((await s.eventos())[0]!.resolvedAt).toBeInstanceOf(Date);
    await s.metricas("ga4", "sesiones", { "2026-12-10": 5 });
    await evaluateSiteAlerts(s.worker, s.site.id, new Date("2026-12-11T10:00:00Z"));
    const eventos = await s.eventos();
    expect(eventos.length).toBe(2);
    expect(eventos.filter((e) => e.state === "abierta").length).toBe(1);
  });

  it("dos evaluaciones concurrentes del mismo periodo generan un solo evento", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": 1 });
    const regla = await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    const resultados = await Promise.all(Array.from({ length: 6 }, () => s.worker.alerts.events.apply(regla.id, { cumple: true, period: "2026-12-09", code: "umbral_no_alcanzado", values: { valor: 1, umbral: 5 } })));
    expect(resultados.filter((r) => r === "evento_creado").length).toBe(1);
    expect((await s.eventos()).length).toBe(1);
  });

  it("una regla pausada no genera eventos", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": 1 });
    const regla = await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    await s.data.alerts.rules.setState(regla.id, "pausada");
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(await s.eventos()).toEqual([]);
    expect(await s.worker.alerts.events.apply(regla.id, { cumple: true, period: "2026-12-09", code: "umbral_no_alcanzado", values: {} })).toBe("regla_inactiva");
  });
});

describe("objetivos por periodo", () => {
  it("el último periodo completo de un día, una semana y un mes", () => {
    expect(lastCompletePeriod("dia", "2026-12-10")).toEqual({ from: "2026-12-09", to: "2026-12-09" });
    expect(lastCompletePeriod("semana", "2026-12-10")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(lastCompletePeriod("semana", "2026-12-07")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(lastCompletePeriod("mes", "2026-12-10")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(lastCompletePeriod("mes", "2026-01-05")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("un objetivo mínimo semanal incumplido dispara; un periodo con huecos no se juzga", async () => {
    const s = await seed();
    await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "suma", period: "semana", direction: "minimo", target: 800 });
    await s.metricas("ga4", "sesiones", serie("2026-12-06", 6, 100)); // faltan días de la semana
    let informe = await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(informe.find((r) => r.kind === "meta")).toMatchObject({ status: "sin_datos", reason: "periodo_incompleto" });
    await s.metricas("ga4", "sesiones", { "2026-11-30": 100 });
    informe = await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(informe.find((r) => r.kind === "meta")?.status).toBe("cumple");
    expect((await s.eventos())[0]).toMatchObject({ code: "objetivo_no_cumplido", periodEvaluated: "2026-11-30", values: { valor: 700, objetivo: 800 } });
  });

  it("archivar el objetivo archiva su regla", async () => {
    const s = await seed();
    const objetivo = await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "media", period: "dia", direction: "minimo", target: 1 });
    await s.data.alerts.goals.setState(objetivo.id, "archivado");
    expect((await s.data.alerts.rules.list(s.site.id)).some((r) => r.kind === "meta")).toBe(false);
    expect(await s.data.alerts.goals.list(s.site.id)).toEqual([]);
  });

  it("una regla de objetivo archivado no se reactiva sola y reactivar el objetivo respeta la pausa", async () => {
    const s = await seed();
    const objetivo = await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "media", period: "dia", direction: "minimo", target: 1 });
    const regla = (await s.data.alerts.rules.list(s.site.id)).find((r) => r.kind === "meta")!;
    await s.data.alerts.rules.setState(regla.id, "pausada");
    await s.data.alerts.goals.setState(objetivo.id, "activo");
    expect((await s.data.alerts.rules.get(regla.id))?.state).toBe("pausada");
    await s.data.alerts.goals.setState(objetivo.id, "archivado");
    await expect(s.data.alerts.rules.setState(regla.id, "activa")).rejects.toThrow(/objetivo archivado/);
    expect((await s.data.alerts.rules.get(regla.id))?.state).toBe("archivada");
  });
});

describe("reglas incorporadas de fuente y de zona horaria", () => {
  it("la fuente desfasada dispara una vez por transición y la zona horaria cambiada dispara su regla", async () => {
    const s = await seed();
    const ga4 = await s.data.connections.create({ siteId: s.site.id, source: "ga4", credentials: "x", dayBasis: "ga4:UTC" });
    await s.data.connections.setStatus(ga4.id, "active");
    await s.data.connections.recordReadResult(ga4.id, { ok: true });
    await s.metricas("ga4", "sesiones", { "2026-12-05": 1 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    let eventos = await s.eventos();
    expect(eventos.map((e) => e.code)).toEqual(["fuente_desfasada"]);
    expect(eventos[0]!.values).toEqual({ estado: "desfasado", ultimoDia: "2026-12-05" });

    await s.data.connections.recordReadResult(ga4.id, { ok: false, errorCode: "zona_horaria_cambiada", authFailure: false });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    eventos = await s.eventos();
    expect(eventos.map((e) => e.code).sort()).toEqual(["fuente_desfasada", "zona_horaria_cambiada"]);
    expect(eventos.find((e) => e.code === "zona_horaria_cambiada")!.values).toEqual({ fuente: "ga4", baseDia: "ga4:UTC" });
    // La fuente desfasada se resuelve: con ese error el aviso lo da la regla de zona horaria.
    expect(eventos.find((e) => e.code === "fuente_desfasada")!.state).toBe("resuelta");
  });
});

describe("trabajo, aislamiento y permisos", () => {
  it("el trabajo de evaluación no sale a la red", async () => {
    const s = await seed();
    // El trabajo usa el reloj real: el dato va en el día anterior a hoy.
    await s.metricas("ga4", "sesiones", { [addDays(new Date().toISOString().slice(0, 10), -1)]: 1 });
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    const { contexto, salidas } = buildJobContext();
    const resultado = await processJob(evaluarAlertasJob as never, { workspaceId: s.workspaceId, siteId: s.site.id, trigger: "prueba" }, contexto);
    expect(resultado).toBe("procesado");
    expect(salidas).toEqual([]);
    expect((await s.eventos()).length).toBe(1);
  });

  it("los eventos y las reglas de un espacio no se ven desde otro y no se crean sobre webs ajenas", async () => {
    const a = await seed();
    const b = await createWorkspace();
    expect(await b.alerts.rules.list(a.site.id)).toEqual([]);
    expect(await b.alerts.events.list(a.site.id)).toEqual([]);
    await expect(b.alerts.annotations.create({ siteId: a.site.id, date: "2026-12-01", text: "ajena" })).rejects.toThrow(/web no existe/);
    await expect(b.alerts.rules.create({ kind: "umbral", siteId: a.site.id, source: "ga4", metric: "sesiones", operator: "mayor", threshold: 1 })).rejects.toThrow(/web no existe/);
  });

  it("la web no puede borrar nada y el trabajador no puede crear reglas ni anotaciones", async () => {
    const s = await seed();
    await expectPgError(webDb().execute(sql`delete from alert_event`), "42501");
    await expectPgError(webDb().execute(sql`delete from alert_rule`), "42501");
    await expectPgError(webDb().execute(sql`delete from goal`), "42501");
    await expectPgError(webDb().execute(sql`delete from annotation`), "42501");
    await expectPgError(webDb().execute(sql`insert into alert_event (workspace_id, site_id, rule_id, code, period_evaluated) values ('a', gen_random_uuid(), gen_random_uuid(), 'fuente_desfasada', '2026-12-01')`), "42501");
    await expectPgError(s.worker.alerts.annotations.create({ siteId: s.site.id, date: "2026-12-01", text: "x" }), "42501");
    await expectPgError(workerDb().execute(sql`update alert_rule set state = 'pausada'`), "42501");
  });
});

describe("anotaciones", () => {
  it("guardan el día en UTC, se listan por rango y se archivan sin borrarse", async () => {
    const s = await seed();
    const nota = await s.data.alerts.annotations.create({ siteId: s.site.id, date: "2026-12-01", text: "  Cambio de la portada  " });
    await s.data.alerts.annotations.create({ siteId: s.site.id, date: "2026-12-20", text: "Campaña" });
    expect(nota).toMatchObject({ date: "2026-12-01", text: "Cambio de la portada", kind: "manual", state: "activa" });
    expect((await s.data.alerts.annotations.list(s.site.id, { from: "2026-12-05" })).map((n) => n.text)).toEqual(["Campaña"]);
    await s.data.alerts.annotations.archive(nota.id);
    expect((await s.data.alerts.annotations.list(s.site.id)).length).toBe(1);
    expect((await s.data.alerts.annotations.list(s.site.id, { includeArchived: true })).length).toBe(2);
  });

  it("rechaza fechas inválidas, textos vacíos, con saltos de línea o demasiado largos", async () => {
    const s = await seed();
    const crear = (date: string, text: string) => s.data.alerts.annotations.create({ siteId: s.site.id, date, text });
    await expect(crear("2026-13-01", "x")).rejects.toThrow();
    await expect(crear("2026-12-01", "   ")).rejects.toThrow();
    await expect(crear("2026-12-01", "a\nb")).rejects.toThrow();
    await expect(crear("2026-12-01", "a".repeat(501))).rejects.toThrow();
  });

  it("la web marca eventos como vistos sin tocar nada más", async () => {
    const s = await seed();
    await s.metricas("ga4", "sesiones", { "2026-12-09": 1 });
    await s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "sesiones", operator: "menor", threshold: 5 });
    await evaluateSiteAlerts(s.worker, s.site.id, AHORA);
    expect(await s.data.alerts.events.list(s.site.id, { unseenOnly: true })).toHaveLength(1);
    expect(await s.data.alerts.events.markSeen(s.site.id)).toBe(1);
    expect(await s.data.alerts.events.list(s.site.id, { unseenOnly: true })).toHaveLength(0);
  });
});
