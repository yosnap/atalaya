import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createGuardedRequester } from "../connectors/connector";
import { createRecordingTransport } from "../connectors/recording-transport";
import { withReadAllowlist } from "../connectors/read-endpoints";
import { SpendPermitRequiredError, isIssuedSpendPermit } from "../connectors/spend-permit";
import { seoCostLedger } from "../db/schema/seo";
import { closeDatabasesAfterAll, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { crearLogger } from "../logger";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { BudgetExceededError, DuplicateReservationError, ReservationNotFoundError, STALE_RESERVATION_MS, createSeoBudget } from "./budget";
import { madridMonthRange } from "./madrid-month";
import { estimateAuditUsd, estimateRanksUsd } from "./prices";

closeDatabasesAfterAll();
afterAll(() => undefined);

async function setup(presupuesto: number, ahora?: Date) {
  const s = await seedSpaceWithSite();
  await s.data.seoFeatures.set(s.site.id, "posiciones", true);
  await s.data.settings.setSeoMonthlyBudgetUsd(presupuesto);
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", secretos: [], destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const budget = createSeoBudget({ db: workerDb(), workspaceId: s.workspaceId, logger, now: ahora ? () => ahora : undefined });
  return { ...s, budget, lineas };
}
let contador = 0;
const entrada = (siteId: string, estimatedUsd: number, referenceId = `lote-${++contador}`) => ({ siteId, kind: "posiciones" as const, feature: "posiciones" as const, referenceId, estimatedUsd });

describe("presupuesto mensual de SEO", () => {
  it("el rol de la web reserva, confirma y libera gasto (investigación desde el panel)", async () => {
    const s = await seedSpaceWithSite();
    await s.data.seoFeatures.set(s.site.id, "posiciones", true);
    await s.data.settings.setSeoMonthlyBudgetUsd(10);
    const budget = createSeoBudget({ db: webDb(), workspaceId: s.workspaceId });
    const permiso = await budget.reserveSpend(entrada(s.site.id, 2));
    await budget.confirmSpend(permiso, 1);
    expect((await budget.monthSummary()).committedUsd).toBe(1);
    const otro = await budget.reserveSpend(entrada(s.site.id, 3));
    await budget.releaseSpend(otro);
    expect((await budget.monthSummary()).committedUsd).toBe(1);
  });

  it("reserva, confirma con coste real distinto y libera lo sobrante", async () => {
    const { budget, site } = await setup(10);
    const permiso = await budget.reserveSpend(entrada(site.id, 4));
    expect(isIssuedSpendPermit(permiso)).toBe(true);
    expect((await budget.monthSummary()).committedUsd).toBe(4);
    await budget.confirmSpend(permiso, 1.5);
    expect((await budget.monthSummary()).committedUsd).toBe(1.5);
    await expect(budget.confirmSpend(permiso, 1)).rejects.toBeInstanceOf(ReservationNotFoundError);
  });

  it("rechaza sin permiso cuando no cabe, y la llamada no sale", async () => {
    const { budget, site } = await setup(1);
    const rec = createRecordingTransport();
    const pedir = createGuardedRequester({ isActive: () => true, transport: withReadAllowlist(rec.transport) });
    await expect(budget.reserveSpend(entrada(site.id, 2))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(rec.count()).toBe(0);
    await expect(pedir({ workspaceId: "x" }, { url: "https://api.dataforseo.com/v3/serp/google/organic/live/regular", method: "POST", body: "[]" })).rejects.toBeInstanceOf(SpendPermitRequiredError);
    expect(rec.count()).toBe(0);
  });

  it("una segunda reserva viva de la misma referencia falla en la base y no gasta dos veces", async () => {
    const { budget, site } = await setup(10);
    await budget.reserveSpend(entrada(site.id, 1, "misma"));
    const r = await Promise.allSettled([budget.reserveSpend(entrada(site.id, 1, "misma")), budget.reserveSpend(entrada(site.id, 1, "misma"))]);
    expect(r.every((x) => x.status === "rejected" && x.reason instanceof DuplicateReservationError)).toBe(true);
    expect((await budget.monthSummary()).committedUsd).toBe(1);
  });

  it("presupuesto 0 apaga todo gasto", async () => {
    const { budget, site, lineas } = await setup(0);
    await expect(budget.reserveSpend(entrada(site.id, 0.01))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(lineas.join("")).toContain("seo.presupuesto.rechazado");
  });

  it("dos reservas simultáneas no superan el presupuesto", async () => {
    const { budget, site } = await setup(1);
    const r = await Promise.allSettled(Array.from({ length: 6 }, () => budget.reserveSpend(entrada(site.id, 0.4))));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(2);
    expect((await budget.monthSummary()).committedUsd).toBeCloseTo(0.8, 6);
  });

  it("liberar tras un error devuelve el importe", async () => {
    const { budget, site } = await setup(1);
    const permiso = await budget.reserveSpend(entrada(site.id, 0.9));
    await expect(budget.reserveSpend(entrada(site.id, 0.5))).rejects.toBeInstanceOf(BudgetExceededError);
    await budget.releaseSpend(permiso);
    await expect(budget.reserveSpend(entrada(site.id, 0.5))).resolves.toBeDefined();
  });

  it("el mes natural es el de Madrid y no mezcla meses", async () => {
    const { desde, hasta } = madridMonthRange(new Date("2026-12-31T22:30:00Z"));
    expect(desde.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(hasta.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    expect(madridMonthRange(new Date("2026-12-31T23:30:00Z")).desde.toISOString()).toBe("2026-12-31T23:00:00.000Z");
    const julio = madridMonthRange(new Date("2026-07-15T10:00:00Z"));
    expect(julio.desde.toISOString()).toBe("2026-06-30T22:00:00.000Z");
    const { site, budget, workspaceId } = await setup(1, new Date("2026-12-31T22:30:00Z"));
    await budget.reserveSpend(entrada(site.id, 1));
    const enero = createSeoBudget({ db: workerDb(), workspaceId, now: () => new Date("2026-12-31T23:30:00Z") });
    expect((await enero.monthSummary()).committedUsd).toBe(0);
    await expect(enero.reserveSpend(entrada(site.id, 1))).resolves.toBeDefined();
  });

  it("una reserva de más de 24 horas sin confirmar sigue contando y avisa", async () => {
    const ahora = new Date();
    const { budget, site, lineas, workspaceId } = await setup(1, ahora);
    await budget.reserveSpend(entrada(site.id, 0.9));
    await ownerDb().update(seoCostLedger).set({ createdAt: new Date(ahora.getTime() - STALE_RESERVATION_MS - 1000) }).where(eq(seoCostLedger.workspaceId, workspaceId));
    const mes = madridMonthRange(ahora);
    if (new Date(ahora.getTime() - STALE_RESERVATION_MS - 1000) < mes.desde) return; // principio de mes: la reserva cae en el mes anterior
    await expect(budget.reserveSpend(entrada(site.id, 0.5))).rejects.toBeInstanceOf(BudgetExceededError);
    expect(lineas.join("")).toContain("reservas_sin_confirmar");
  });

  it("estimaciones", () => {
    expect(estimateRanksUsd(100)).toBe(0.48);
    expect(estimateAuditUsd(500, false)).toBeGreaterThan(estimateAuditUsd(0, false));
    expect(estimateAuditUsd(500, true)).toBeGreaterThan(estimateAuditUsd(500, false));
  });
});
