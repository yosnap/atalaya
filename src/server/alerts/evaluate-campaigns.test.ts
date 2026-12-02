import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { CampaignRuleError } from "../db/repositories/alerts";
import { metricDaily } from "../db/schema/core";
import { closeDatabasesAfterAll, ownerDb, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { evaluateSiteAlerts } from "./evaluate";

closeDatabasesAfterAll();

/** 03:00 UTC del 10 de diciembre: en Madrid ya es el 10, así que el último día completo es el 9. */
const AHORA = new Date("2026-12-10T03:00:00Z");

async function seed(plataforma: "meta_ads" | "google_ads" = "meta_ads") {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("campanas", true);
  await s.data.modules.setForSite(s.site.id, "campanas", true);
  const proveedor = await s.data.providerAccounts.create({ provider: plataforma === "meta_ads" ? "meta" : "google", label: "Anuncios", credentials: JSON.stringify({ access_token: "x" }) });
  const cuenta = await s.data.adAccounts.upsertDiscovered({ providerAccountId: proveedor.id, platform: plataforma, externalId: plataforma === "meta_ads" ? "act_1" : "1234567890", currencyCode: "EUR", timeZone: "Europe/Madrid" });
  await s.data.adAccounts.linkToSite(cuenta.id, s.site.id);
  await s.data.alerts.rules.ensureTokenRule(s.site.id, plataforma);
  const worker = forWorkspace(workerDb(), s.workspaceId);
  const campana = await worker.adCampaigns.upsertSeen(cuenta.id, { externalId: "c-1", name: "Campaña de prueba", status: "activa" });
  const filas = async (dia: string, valores: Record<string, number>, campanaExterna = "c-1") => {
    await ownerDb()
      .insert(metricDaily)
      .values(Object.entries(valores).map(([metric, value]) => ({ workspaceId: s.workspaceId, siteId: s.site.id, module: "campanas" as const, source: plataforma, metric, dimensionKey: "campaign", dimensionValue: campanaExterna, date: dia, value })));
  };
  const regla = (metric: "gasto" | "cpa", threshold: number, operator: "mayor" | "menor" = "mayor") =>
    s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: plataforma, metric, operator, threshold, campaignId: campana.id });
  return { ...s, worker, cuenta, campana, proveedor, filas, regla, plataforma };
}

const informe = (s: Awaited<ReturnType<typeof seed>>, now = AHORA) => evaluateSiteAlerts(s.worker, s.site.id, now);

describe("umbrales de campaña", () => {
  it("dispara cuando el gasto del último día completo supera el umbral y no cuando no lo supera", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 120, conversiones: 4 });
    const alta = await s.regla("gasto", 100);
    const baja = await s.regla("gasto", 500);
    await informe(s);
    const eventos = await s.data.alerts.events.list(s.site.id);
    expect(eventos.filter((e) => e.ruleId === alta.id)).toHaveLength(1);
    expect(eventos.filter((e) => e.ruleId === baja.id)).toHaveLength(0);
    expect(eventos.find((e) => e.ruleId === alta.id)).toMatchObject({ code: "umbral_superado", periodEvaluated: "2026-12-09", values: { valor: 120, umbral: 100 } });
  });

  it("no mira el día en curso aunque tenga datos", async () => {
    const s = await seed();
    await s.filas("2026-12-10", { gasto: 999 });
    await s.regla("gasto", 100);
    const r = await informe(s);
    expect(r.find((x) => x.kind === "umbral")).toMatchObject({ status: "sin_datos", reason: "dia_sin_datos" });
  });

  it("el CPA se calcula con las conversiones del día", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 100, conversiones: 4 });
    const regla = await s.regla("cpa", 20);
    await informe(s);
    const [evento] = (await s.data.alerts.events.list(s.site.id)).filter((e) => e.ruleId === regla.id);
    expect(evento).toMatchObject({ code: "umbral_superado", values: { valor: 25, umbral: 20, conversiones: 4 } });
  });

  it("con gasto y sin conversiones, la regla de CPA se dispara si el gasto supera el CPA máximo", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 60, conversiones: 0 });
    const supera = await s.regla("cpa", 50);
    const noSupera = await s.regla("cpa", 80);
    await informe(s);
    const eventos = await s.data.alerts.events.list(s.site.id);
    expect(eventos.find((e) => e.ruleId === supera.id)?.values).toMatchObject({ valor: 60, umbral: 50, sinConversiones: 1 });
    expect(eventos.find((e) => e.ruleId === noSupera.id)).toBeUndefined();
  });

  it("sin gasto y sin conversiones el CPA no se evalúa", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 0, conversiones: 0 });
    await s.regla("cpa", 10);
    const r = await informe(s);
    expect(r.find((x) => x.kind === "umbral")).toMatchObject({ status: "sin_datos", reason: "sin_gasto" });
  });

  it("releer el mismo día no duplica el evento", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 120 });
    const regla = await s.regla("gasto", 100);
    await informe(s);
    await informe(s);
    expect((await s.data.alerts.events.list(s.site.id)).filter((e) => e.ruleId === regla.id)).toHaveLength(1);
  });

  it("ignora los datos de otra campaña de la misma cuenta", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 900 }, "c-otra");
    await s.filas("2026-12-09", { gasto: 5 });
    await s.regla("gasto", 100);
    await informe(s);
    expect(await s.data.alerts.events.list(s.site.id)).toHaveLength(0);
  });

  it("el evento no lleva el nombre de la campaña", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 120 });
    await s.regla("gasto", 100);
    await informe(s);
    expect(JSON.stringify(await s.data.alerts.events.list(s.site.id))).not.toContain("Campaña de prueba");
  });

  it("con el módulo de campañas apagado no se evalúa y lo dice", async () => {
    const s = await seed();
    await s.filas("2026-12-09", { gasto: 120 });
    await s.regla("gasto", 100);
    await s.data.modules.setForSite(s.site.id, "campanas", false);
    const r = await informe(s);
    expect(r.find((x) => x.kind === "umbral")).toMatchObject({ status: "modulo_apagado" });
  });
});

describe("alta de reglas de campaña", () => {
  it("rechaza una campaña de otra cuenta o de otra plataforma", async () => {
    const s = await seed("meta_ads");
    const otra = await seed("google_ads");
    await expect(s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "meta_ads", metric: "gasto", operator: "mayor", threshold: 1, campaignId: otra.campana.id })).rejects.toBeInstanceOf(CampaignRuleError);
    await expect(s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "google_ads", metric: "gasto", operator: "mayor", threshold: 1, campaignId: s.campana.id })).rejects.toBeInstanceOf(CampaignRuleError);
  });

  it("rechaza una métrica que no sea gasto o cpa y una fuente que no sea de anuncios", async () => {
    const s = await seed();
    await expect(s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "meta_ads", metric: "clics", operator: "mayor", threshold: 1, campaignId: s.campana.id })).rejects.toThrow();
    await expect(s.data.alerts.rules.create({ kind: "umbral", siteId: s.site.id, source: "ga4", metric: "gasto", operator: "mayor", threshold: 1, campaignId: s.campana.id })).rejects.toThrow();
  });

  it("una regla de otro espacio de trabajo no es visible", async () => {
    const a = await seed();
    const b = await seed();
    const regla = await a.regla("gasto", 100);
    expect(await b.data.alerts.rules.get(regla.id)).toBeUndefined();
    expect(await b.data.alerts.rules.list(a.site.id)).toEqual([]);
  });

  it("la web no puede ligar una regla a una campaña de otro espacio", async () => {
    const a = await seed();
    const b = await seed();
    await expect(b.data.alerts.rules.create({ kind: "umbral", siteId: b.site.id, source: "meta_ads", metric: "gasto", operator: "mayor", threshold: 1, campaignId: a.campana.id })).rejects.toBeInstanceOf(CampaignRuleError);
  });
});

describe("token por caducar", () => {
  it("la regla incorporada nace al ligar la cuenta y no se duplica", async () => {
    const s = await seed();
    await s.data.alerts.rules.ensureTokenRule(s.site.id, "meta_ads");
    const reglas = (await s.data.alerts.rules.list(s.site.id)).filter((r) => r.kind === "token_por_caducar");
    expect(reglas).toHaveLength(1);
    expect(reglas[0]).toMatchObject({ builtin: true, source: "meta_ads" });
  });

  it("avisa a 7 días o menos, no antes, y no repite el evento", async () => {
    const s = await seed();
    await s.data.providerAccounts.setTokenExpiry(s.proveedor.id, new Date("2026-12-20T00:00:00Z"));
    await informe(s);
    expect((await s.data.alerts.events.list(s.site.id)).filter((e) => e.code === "token_por_caducar")).toHaveLength(0);
    await s.data.providerAccounts.setTokenExpiry(s.proveedor.id, new Date("2026-12-15T00:00:00Z"));
    await informe(s);
    await informe(s);
    const eventos = (await s.data.alerts.events.list(s.site.id)).filter((e) => e.code === "token_por_caducar");
    expect(eventos).toHaveLength(1);
    expect(eventos[0]!.values).toMatchObject({ diasRestantes: 4 });
  });

  it("con el módulo de campañas apagado no se evalúa ni se avisa", async () => {
    const s = await seed();
    await s.data.providerAccounts.setTokenExpiry(s.proveedor.id, new Date("2026-12-15T00:00:00Z"));
    await s.data.modules.setForWorkspace("campanas", false);
    const r = await informe(s);
    expect(r.find((x) => x.kind === "token_por_caducar")).toMatchObject({ status: "modulo_apagado", reason: "modulo_apagado" });
    expect((await s.data.alerts.events.list(s.site.id)).filter((e) => e.code === "token_por_caducar")).toHaveLength(0);
  });

  it("sin caducidad conocida no se evalúa", async () => {
    const s = await seed();
    const r = await informe(s);
    expect(r.find((x) => x.kind === "token_por_caducar")).toMatchObject({ status: "sin_datos", reason: "sin_caducidad" });
  });
});
