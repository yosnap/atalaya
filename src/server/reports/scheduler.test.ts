import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { report, reportDelivery } from "../db/schema/reports";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { isoWeekKey, listOrphanedPending, periodKeyFor, planDueReports } from "./scheduler";
import { createReport } from "./service";

closeDatabasesAfterAll();

const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);

async function informe(datos: Record<string, unknown>) {
  const s = await seedSpaceWithSite();
  const r = await createReport({ getData }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"], ...datos } });
  return { ...s, r };
}
const entregas = (id: string) => ownerDb().select().from(reportDelivery).where(eq(reportDelivery.reportId, id));
const vencer = (id: string, cuando: Date) => ownerDb().update(report).set({ nextSendAt: cuando }).where(eq(report.id, id));

describe("claves de periodo", () => {
  it("mes, semana ISO y día de Madrid", () => {
    expect(periodKeyFor("mes_anterior", new Date("2026-12-02T08:00:00Z"))).toBe("2026-11");
    expect(periodKeyFor("mes_anterior", new Date("2027-01-01T08:00:00Z"))).toBe("2026-12");
    expect(periodKeyFor("semana_anterior", new Date("2026-12-02T08:00:00Z"))).toBe("2026-W48");
    expect(periodKeyFor("ultimos_30_dias", new Date("2026-12-02T23:30:00Z"))).toBe("2026-12-03");
    expect(isoWeekKey("2026-01-01")).toBe("2026-W01");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
  });

  it("en el cambio de hora de octubre el periodo sigue siendo el del reloj de Madrid", () => {
    expect(periodKeyFor("mes_anterior", new Date("2026-10-25T07:00:00Z"))).toBe("2026-09");
    expect(periodKeyFor("ultimos_30_dias", new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
  });
});

describe("planificador de informes", () => {
  it("dos planificadores a la vez crean un solo envío y adelantan la fecha", async () => {
    const s = await informe({ period: "semana_anterior", schedule: { tipo: "semanal", diaSemana: 1, hora: "09:00" } });
    const ahora = new Date("2026-12-02T10:00:00Z");
    await vencer(s.r.id, new Date("2026-12-02T08:00:00Z"));
    const resultados = await Promise.all([planDueReports(workerDb(), ahora), planDueReports(workerDb(), ahora)]);
    expect(resultados.flat()).toHaveLength(1);
    const filas = await entregas(s.r.id);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ periodKey: "2026-W48", status: "pendiente", workspaceId: s.workspaceId });
    const [actual] = await ownerDb().select().from(report).where(eq(report.id, s.r.id));
    expect(actual!.nextSendAt!.getTime()).toBeGreaterThan(ahora.getTime());
  });

  it("repetir tras un reinicio no duplica y una parada larga planifica un solo envío", async () => {
    const s = await informe({ schedule: { tipo: "semanal", diaSemana: 1, hora: "09:00" } });
    await vencer(s.r.id, new Date("2026-10-01T08:00:00Z"));
    const ahora = new Date("2026-12-02T10:00:00Z");
    expect(await planDueReports(workerDb(), ahora)).toHaveLength(1);
    expect(await planDueReports(workerDb(), ahora)).toHaveLength(0);
    expect(await entregas(s.r.id)).toHaveLength(1);
    // Misma clave de periodo con la fecha reabierta: la restricción única lo impide.
    await vencer(s.r.id, new Date("2026-12-02T08:00:00Z"));
    expect(await planDueReports(workerDb(), new Date("2026-12-02T11:00:00Z"))).toHaveLength(0);
    expect(await entregas(s.r.id)).toHaveLength(1);
  });

  it("un informe desactivado o sin fecha no planifica", async () => {
    const s = await informe({ schedule: { tipo: "semanal", diaSemana: 1, hora: "09:00" } });
    await vencer(s.r.id, new Date("2026-12-02T08:00:00Z"));
    await ownerDb().update(report).set({ active: false }).where(eq(report.id, s.r.id));
    expect(await planDueReports(workerDb(), new Date("2026-12-02T10:00:00Z"))).toHaveLength(0);
    const n = await informe({});
    expect(await planDueReports(workerDb(), new Date("2026-12-02T10:00:00Z"))).not.toContainEqual(expect.objectContaining({ reportId: n.r.id }));
    expect(await entregas(s.r.id)).toHaveLength(0);
  });
});

describe("envíos pendientes huérfanos", () => {
  it("solo se reencolan los pendientes con más de cinco minutos", async () => {
    const { r, workspaceId } = await informe({});
    const ahora = new Date();
    const crear = async (periodKey: string, status: string, hace: number) => {
      const [f] = await ownerDb().insert(reportDelivery).values({ workspaceId, reportId: r.id, periodKey, scheduledFor: ahora, status, createdAt: new Date(ahora.getTime() - hace) }).returning({ id: reportDelivery.id });
      return f!.id;
    };
    const viejo = await crear("2026-01", "pendiente", 10 * 60_000);
    await crear("2026-02", "pendiente", 60_000);
    await crear("2026-03", "enviado", 10 * 60_000);
    const ids = (await listOrphanedPending(workerDb(), ahora)).map((f) => f.id);
    expect(ids).toContain(viejo);
    expect(ids).toHaveLength(1);
  });
});
