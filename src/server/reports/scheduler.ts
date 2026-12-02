import { and, eq, isNotNull, lt, lte } from "drizzle-orm";
import type { Logger } from "pino";
import type { ReportPeriod, ReportSchedule } from "../../shared/report-schema";
import type { Database } from "../db";
import { report, reportDelivery } from "../db/schema/reports";
import { periodRange } from "./compose";
import { addDays, computeNextSendAt, isoWeekday, madridDay } from "./schedule";

/** Semana ISO (`AAAA-Www`) del día que se pasa; el año es el de su jueves. */
export function isoWeekKey(dia: string): string {
  const jueves = addDays(dia, 4 - isoWeekday(dia));
  const anio = Number(jueves.slice(0, 4));
  const diasDesdeEnero = Math.round((Date.parse(`${jueves}T00:00:00Z`) - Date.parse(`${anio}-01-01T00:00:00Z`)) / 86_400_000);
  return `${anio}-W${String(Math.floor(diasDesdeEnero / 7) + 1).padStart(2, "0")}`;
}

/**
 * Clave del periodo que cubre un envío planificado en `ahora`: `2026-11` (mes anterior), `2026-W48` (semana
 * anterior) o el día de Madrid (últimos 30 días). Es la clave de idempotencia del envío.
 */
export function periodKeyFor(periodo: ReportPeriod, ahora: Date): string {
  if (periodo === "ultimos_30_dias") return madridDay(ahora);
  const { desde } = periodRange(periodo, ahora);
  return periodo === "mes_anterior" ? desde.slice(0, 7) : isoWeekKey(desde);
}

export interface PlannedDelivery {
  id: string;
  workspaceId: string;
  reportId: string;
  periodKey: string;
}

/**
 * Crea el envío pendiente de cada informe vencido y adelanta su próxima fecha. Cada informe se trata en su propia
 * transacción con la fila bloqueada (`SKIP LOCKED`): dos planificadores a la vez no pueden tomar el mismo informe, y
 * la restricción única (informe, periodo) cubre cualquier otro cruce. Tras un reinicio o una parada larga solo se
 * planifica un envío por informe y se salta a la siguiente fecha futura. Un informe desactivado no planifica.
 */
export async function planDueReports(db: Database, ahora: Date = new Date(), logger?: Logger): Promise<PlannedDelivery[]> {
  const vencidos = await db
    .select({ id: report.id, workspaceId: report.workspaceId })
    .from(report)
    .where(and(eq(report.active, true), isNotNull(report.nextSendAt), lte(report.nextSendAt, ahora)));
  const creados: PlannedDelivery[] = [];
  for (const candidato of vencidos) {
    try {
      const envio = await db.transaction(async (tx) => {
        const [fila] = await tx
          .select({ id: report.id, period: report.period, schedule: report.schedule, nextSendAt: report.nextSendAt, active: report.active })
          .from(report)
          .where(and(eq(report.workspaceId, candidato.workspaceId), eq(report.id, candidato.id)))
          .for("update", { skipLocked: true });
        if (!fila || !fila.active || !fila.nextSendAt || fila.nextSendAt.getTime() > ahora.getTime()) return undefined;
        const periodKey = periodKeyFor(fila.period as ReportPeriod, ahora);
        const siguiente = computeNextSendAt(fila.schedule as ReportSchedule, ahora);
        await tx.update(report).set({ nextSendAt: siguiente }).where(and(eq(report.workspaceId, candidato.workspaceId), eq(report.id, candidato.id)));
        const [nuevo] = await tx
          .insert(reportDelivery)
          .values({ workspaceId: candidato.workspaceId, reportId: candidato.id, periodKey, scheduledFor: fila.nextSendAt })
          .onConflictDoNothing({ target: [reportDelivery.reportId, reportDelivery.periodKey] })
          .returning({ id: reportDelivery.id });
        return nuevo ? { id: nuevo.id, workspaceId: candidato.workspaceId, reportId: candidato.id, periodKey } : undefined;
      });
      if (envio) creados.push(envio);
    } catch (error) {
      logger?.error({ evento: "informes.planificar_fallido", espacio: candidato.workspaceId, informeId: candidato.id, err: error }, "No se pudo planificar un informe");
    }
  }
  if (creados.length > 0) logger?.info({ evento: "informes.planificados", total: creados.length }, "Envíos de informe planificados");
  return creados;
}

/** Un envío `pendiente` más viejo que esto no tiene trabajo en cola: el proceso cayó entre la transacción y el encolado. */
const PENDIENTE_HUERFANO_MS = 5 * 60_000;

/**
 * Envíos `pendiente` con más de cinco minutos para volver a encolar. Es idempotente: el encolado usa el id del envío
 * como clave única y `deliverReport` solo toma la fila desde `pendiente` o `fallido`, así que un duplicado no reenvía.
 */
export async function listOrphanedPending(db: Database, ahora: Date = new Date()): Promise<{ id: string; workspaceId: string }[]> {
  return db
    .select({ id: reportDelivery.id, workspaceId: reportDelivery.workspaceId })
    .from(reportDelivery)
    .where(and(eq(reportDelivery.status, "pendiente"), lt(reportDelivery.createdAt, new Date(ahora.getTime() - PENDIENTE_HUERFANO_MS))));
}
