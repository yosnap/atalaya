import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { reportAiSummary } from "../schema/reports";

export interface AiSummaryRow {
  text: string;
  provider: string;
  model: string;
  createdAt: Date;
}

/** Resúmenes por IA de los informes. El trabajador escribe; el rol web solo lee. Un resumen por informe, periodo y huella de datos. */
export function createReportAiSummariesRepository(db: Database, workspaceId: string) {
  const delEspacio = eq(reportAiSummary.workspaceId, workspaceId);
  return {
    async find(reportId: string, periodKey: string, inputHash: string): Promise<AiSummaryRow | undefined> {
      const [fila] = await db
        .select({ text: reportAiSummary.text, provider: reportAiSummary.provider, model: reportAiSummary.model, createdAt: reportAiSummary.createdAt })
        .from(reportAiSummary)
        .where(and(delEspacio, eq(reportAiSummary.reportId, reportId), eq(reportAiSummary.periodKey, periodKey), eq(reportAiSummary.inputHash, inputHash)));
      return fila;
    },

    /** El más reciente del periodo: lo que muestra la vista del informe. */
    async latest(reportId: string, periodKey: string): Promise<AiSummaryRow | undefined> {
      const [fila] = await db
        .select({ text: reportAiSummary.text, provider: reportAiSummary.provider, model: reportAiSummary.model, createdAt: reportAiSummary.createdAt })
        .from(reportAiSummary)
        .where(and(delEspacio, eq(reportAiSummary.reportId, reportId), eq(reportAiSummary.periodKey, periodKey)))
        .orderBy(desc(reportAiSummary.createdAt))
        .limit(1);
      return fila;
    },

    async countSince(desde: Date): Promise<number> {
      const [fila] = await db.select({ n: sql<number>`count(*)::int` }).from(reportAiSummary).where(and(delEspacio, gte(reportAiSummary.createdAt, desde)));
      return fila?.n ?? 0;
    },

    async insert(input: { reportId: string; periodKey: string; inputHash: string; provider: string; model: string; text: string; inputTokens: number | null; outputTokens: number | null }): Promise<void> {
      await db.insert(reportAiSummary).values({ workspaceId, ...input }).onConflictDoNothing();
    },
  };
}
