import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { metricDaily } from "../db/schema/core";
import { closeDatabasesAfterAll, ownerDb, workerDb } from "../db/test/helpers";
import { CAMPAIGN_TRAFFIC_DIMENSION } from "../sources/ga4/queries";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { crossWithGa4, normalizeCampaignName } from "./ga4-cross";

closeDatabasesAfterAll();

const RANGO = { from: "2026-12-01", to: "2026-12-07" };

async function seed(ga4 = true) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("campanas", true);
  await s.data.modules.setForSite(s.site.id, "campanas", true);
  if (ga4) {
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
  }
  const proveedor = await s.data.providerAccounts.create({ provider: "meta", label: "Meta", credentials: JSON.stringify({ access_token: "x" }) });
  const cuenta = await s.data.adAccounts.upsertDiscovered({ providerAccountId: proveedor.id, platform: "meta_ads", externalId: "act_1", currencyCode: "EUR", timeZone: "Europe/Madrid" });
  const worker = forWorkspace(workerDb(), s.workspaceId);
  const rebajas = await worker.adCampaigns.upsertSeen(cuenta.id, { externalId: "111", name: "Rebajas de Invierno", status: "activa" });
  const trafico = async (clave: string, dia: string, v: { sesiones: number; eventos_clave: number; ingresos: number }) => {
    await ownerDb()
      .insert(metricDaily)
      .values(Object.entries(v).map(([metric, value]) => ({ workspaceId: s.workspaceId, siteId: s.site.id, module: "analiticas" as const, source: "ga4", metric, dimensionKey: CAMPAIGN_TRAFFIC_DIMENSION, dimensionValue: clave, date: dia, value })));
  };
  return { ...s, trafico, rebajas, campanas: [rebajas] };
}

describe("cruce con GA4", () => {
  it("normaliza nombres con tildes, mayúsculas y símbolos", () => {
    expect(normalizeCampaignName("  Rebajas de Invierno! ")).toBe("rebajas-de-invierno");
  });

  it("casa por nombre normalizado y por id, suma los días y deja lo demás sin cruzar", async () => {
    const s = await seed();
    await s.trafico("facebook|paid|rebajas_de_invierno", "2026-12-02", { sesiones: 100, eventos_clave: 5, ingresos: 250.5 });
    await s.trafico("facebook|paid|rebajas_de_invierno", "2026-12-03", { sesiones: 50, eventos_clave: 1, ingresos: 10 });
    await s.trafico("meta|cpc|111", "2026-12-03", { sesiones: 10, eventos_clave: 0, ingresos: 0 });
    await s.trafico("google|organic|(not set)", "2026-12-03", { sesiones: 400, eventos_clave: 20, ingresos: 900 });
    const cruce = await crossWithGa4(s.data, s.site.id, RANGO, s.campanas);
    expect(cruce.ga4Active).toBe(true);
    expect(cruce.matched).toHaveLength(1);
    expect(cruce.matched[0]).toMatchObject({ externalId: "111", sessions: 160, conversions: 6, revenue: 260.5 });
    expect(cruce.unmatched).toHaveLength(1);
    expect(cruce.unmatched[0]).toMatchObject({ source: "google", sessions: 400 });
    expect(cruce.warnings.join(" ")).toMatch(/propio modelo/);
  });

  it("no reparte el tráfico cuando dos campañas comparten nombre", async () => {
    const s = await seed();
    const worker = forWorkspace(workerDb(), s.workspaceId);
    const cuenta = (await s.data.adAccounts.list("meta_ads"))[0]!;
    const gemela = await worker.adCampaigns.upsertSeen(cuenta.id, { externalId: "222", name: "REBAJAS de invierno", status: "activa" });
    await s.trafico("facebook|paid|rebajas-de-invierno", "2026-12-02", { sesiones: 100, eventos_clave: 5, ingresos: 0 });
    const cruce = await crossWithGa4(s.data, s.site.id, RANGO, [s.rebajas, gemela]);
    expect(cruce.matched).toEqual([]);
    expect(cruce.unmatched).toHaveLength(1);
  });

  it("con GA4 apagado el cruce va vacío con aviso y no lee métricas", async () => {
    const s = await seed(false);
    await s.trafico("facebook|paid|rebajas", "2026-12-02", { sesiones: 100, eventos_clave: 5, ingresos: 1 });
    const consultas: unknown[] = [];
    const espia = { ...s.data, metrics: { ...s.data.metrics, query: (q: unknown) => { consultas.push(q); return Promise.reject(new Error("no debe leer")); } } } as typeof s.data;
    const cruce = await crossWithGa4(espia, s.site.id, RANGO, s.campanas);
    expect(cruce).toMatchObject({ ga4Active: false, matched: [], unmatched: [] });
    expect(cruce.warnings[0]).toMatch(/apagado/);
    expect(consultas).toHaveLength(0);
  });
});
