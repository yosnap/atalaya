import { and, asc, desc, eq } from "drizzle-orm";
import type { ReportSchedule, ReportSection } from "../../../shared/report-schema";
import type { Database } from "../connection";
import { ReportNotFoundError, SiteNotFoundError, findPgError } from "../errors";
import { report, reportDelivery, reportPdf } from "../schema/reports";

/** Columnas del informe que salen de la capa de datos: todas explícitas, ninguna es un secreto. */
const COLUMNAS = {
  id: report.id,
  siteId: report.siteId,
  name: report.name,
  sections: report.sections,
  period: report.period,
  schedule: report.schedule,
  nextSendAt: report.nextSendAt,
  aiSummary: report.aiSummary,
  active: report.active,
  createdAt: report.createdAt,
  updatedAt: report.updatedAt,
} as const;

export type Report = { [K in keyof typeof COLUMNAS]: (typeof report.$inferSelect)[K] };

/** Envío de un informe tal como sale de la capa de datos: sin identificador del mensaje ni huella del destinatario. */
export interface ReportDeliverySummary {
  id: string;
  periodKey: string;
  scheduledFor: Date;
  status: string;
  attempts: number;
  errorCode: string | null;
  sentAt: Date | null;
  createdAt: Date;
}

export interface ReportValues {
  name: string;
  sections: ReportSection[];
  period: string;
  schedule: ReportSchedule;
  aiSummary: boolean;
  active: boolean;
  nextSendAt: Date | null;
}

export function createReportsRepository(db: Database, workspaceId: string) {
  return {
    async create(siteId: string, valores: Omit<ReportValues, "active">): Promise<Report> {
      try {
        const [fila] = await db.insert(report).values({ workspaceId, siteId, ...valores, active: true }).returning(COLUMNAS);
        return fila!;
      } catch (error) {
        // La clave foránea compuesta impide colgar un informe de una web de otro espacio.
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },

    async get(reportId: string): Promise<Report | undefined> {
      const [fila] = await db.select(COLUMNAS).from(report).where(and(eq(report.workspaceId, workspaceId), eq(report.id, reportId)));
      return fila;
    },

    async listBySite(siteId: string): Promise<Report[]> {
      return db.select(COLUMNAS).from(report).where(and(eq(report.workspaceId, workspaceId), eq(report.siteId, siteId))).orderBy(asc(report.createdAt), asc(report.id));
    },

    async listAll(): Promise<Report[]> {
      return db.select(COLUMNAS).from(report).where(eq(report.workspaceId, workspaceId)).orderBy(asc(report.createdAt), asc(report.id));
    },

    async listDeliveries(reportId: string, limit = 50): Promise<ReportDeliverySummary[]> {
      return db
        .select({
          id: reportDelivery.id,
          periodKey: reportDelivery.periodKey,
          scheduledFor: reportDelivery.scheduledFor,
          status: reportDelivery.status,
          attempts: reportDelivery.attempts,
          errorCode: reportDelivery.errorCode,
          sentAt: reportDelivery.sentAt,
          createdAt: reportDelivery.createdAt,
        })
        .from(reportDelivery)
        .where(and(eq(reportDelivery.workspaceId, workspaceId), eq(reportDelivery.reportId, reportId)))
        .orderBy(desc(reportDelivery.scheduledFor), desc(reportDelivery.id))
        .limit(limit);
    },

    async update(reportId: string, valores: Partial<ReportValues>): Promise<Report> {
      const [fila] = await db.update(report).set(valores).where(and(eq(report.workspaceId, workspaceId), eq(report.id, reportId))).returning(COLUMNAS);
      if (!fila) throw new ReportNotFoundError();
      return fila;
    },

    /**
     * Da por caducado el PDF guardado del informe: es una foto del informe anterior y no se sirve. Se marca, no se
     * borra: el rol web no tiene DELETE sobre la tabla y la fila caducada se reaprovecha al pedir el siguiente.
     */
    async expirePdfs(reportId: string): Promise<void> {
      await db
        .update(reportPdf)
        .set({ expiresAt: new Date() })
        .where(and(eq(reportPdf.workspaceId, workspaceId), eq(reportPdf.reportId, reportId)));
    },
  };
}
