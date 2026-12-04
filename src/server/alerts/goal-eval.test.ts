import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, ownerDb } from "../db/test/helpers";
import { metricDaily } from "../db/schema/core";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { evaluarGoal, lastCompletePeriod } from "./goal-eval";

closeDatabasesAfterAll();

const HOY = "2026-12-10";

async function seed() {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  await s.data.modules.setForWorkspace("campanas", true);
  await s.data.modules.setForSite(s.site.id, "campanas", true);
  const metricas = async (module: "analiticas" | "campanas", source: string, metric: string, valores: Record<string, number>, dimension?: { key: string; value: string }) => {
    await ownerDb().insert(metricDaily).values(
      Object.entries(valores).map(([date, value]) => ({
        workspaceId: s.workspaceId,
        siteId: s.site.id,
        module,
        source,
        metric,
        date,
        value,
        dimensionKey: dimension?.key ?? "",
        dimensionValue: dimension?.value ?? "",
      })),
    );
  };
  const objetivo = async (datos: Partial<Parameters<typeof s.data.alerts.goals.create>[0]> = {}) =>
    s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "suma", period: "dia", direction: "minimo", target: 100, ...datos });
  return { ...s, metricas, objetivo };
}

describe("lastCompletePeriod", () => {
  it("el día evalúa el ayer; la semana, la semana pasada; el mes, el mes pasado", () => {
    expect(lastCompletePeriod("dia", HOY)).toEqual({ from: "2026-12-09", to: "2026-12-09" });
    // 10/12/2026 es jueves: la semana pasada fue del 30/11 al 06/12.
    expect(lastCompletePeriod("semana", HOY)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(lastCompletePeriod("mes", HOY)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });
});

describe("evaluarGoal", () => {
  it("cumple y no cumple según la dirección del objetivo", async () => {
    const s = await seed();
    await s.metricas("analiticas", "ga4", "sesiones", { "2026-12-09": 150 });
    const g = await s.objetivo({ target: 100 });
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "cumple", valor: 150 });
    const g2 = await s.objetivo({ target: 200 });
    expect(await evaluarGoal(s.data, g2, HOY)).toMatchObject({ estado: "no_cumple", valor: 150 });
    const g3 = await s.objetivo({ direction: "maximo", target: 100 });
    expect(await evaluarGoal(s.data, g3, HOY)).toMatchObject({ estado: "no_cumple" });
  });

  it("la agregación media promedia los días del periodo", async () => {
    const s = await seed();
    await s.metricas("analiticas", "ga4", "sesiones", { "2026-12-09": 100, "2026-12-08": 200 });
    const g = await s.objetivo({ period: "semana", aggregation: "media", target: 149 });
    // La semana pasada (30/11-06/12) no tiene datos: la media solo se evalúa cuando el periodo está completo.
    expect((await evaluarGoal(s.data, g, HOY)).estado).toBe("sin_datos");
    const g2 = await s.objetivo({ period: "dia", aggregation: "media", target: 150 });
    expect(await evaluarGoal(s.data, g2, HOY)).toMatchObject({ estado: "no_cumple", valor: 100 });
  });

  it("un periodo con huecos no se juzga", async () => {
    const s = await seed();
    await s.metricas("analiticas", "ga4", "sesiones", { "2026-12-01": 150, "2026-12-03": 150, "2026-12-09": 150 });
    const g = await s.objetivo({ period: "semana" });
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "sin_datos", reason: "periodo_incompleto" });
    const g2 = await s.objetivo({ period: "dia" });
    expect((await evaluarGoal(s.data, g2, HOY)).estado).toBe("cumple");
  });

  it("sin ninguna fila, ventana vacía", async () => {
    const s = await seed();
    const g = await s.objetivo();
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "sin_datos", reason: "ventana_vacia" });
  });

  it("con el módulo apagado no se juzga", async () => {
    const s = await seed();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    const g = await s.objetivo();
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "modulo_apagado" });
  });

  it("las métricas de campaña se agregan sumando las filas por campaña cuando no hay fila total", async () => {
    const s = await seed();
    // Dos campañas el mismo día, sin fila total: el total del día es la suma.
    await ownerDb().insert(metricDaily).values([
      { workspaceId: s.workspaceId, siteId: s.site.id, module: "campanas", source: "meta_ads", metric: "gasto", date: "2026-12-09", value: 30, dimensionKey: "campaign", dimensionValue: "c1" },
      { workspaceId: s.workspaceId, siteId: s.site.id, module: "campanas", source: "meta_ads", metric: "gasto", date: "2026-12-09", value: 20, dimensionKey: "campaign", dimensionValue: "c2" },
    ]);
    const g = await s.objetivo({ source: "meta_ads", metric: "gasto", target: 50 });
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "cumple", valor: 50 });
    const g2 = await s.objetivo({ source: "meta_ads", metric: "gasto", target: 51 });
    expect(await evaluarGoal(s.data, g2, HOY)).toMatchObject({ estado: "no_cumple", valor: 50 });
  });

  it("la fila total manda sobre la suma por campaña", async () => {
    const s = await seed();
    await s.metricas("analiticas", "ga4", "sesiones", { "2026-12-09": 150 });
    await s.metricas("analiticas", "ga4", "sesiones", { "2026-12-09": 999 }, { key: "campaign", value: "c1" });
    const g = await s.objetivo({ target: 100 });
    expect(await evaluarGoal(s.data, g, HOY)).toMatchObject({ estado: "cumple", valor: 150 });
  });
});