import { eq, exists, sql } from "drizzle-orm";
import { DEFAULT_SYNC_HOUR_MADRID } from "../../../shared/connection-sources";
import { SEO_DEFAULT_MONTHLY_BUDGET_USD, seoBudgetSchema } from "../../../shared/seo";
import { syncHourSchema } from "../../../shared/sync-schema";
import type { Database } from "../connection";
import { workspaceSetting } from "../schema/analytics";
import { organization } from "../schema/auth";
import { site } from "../schema/core";

export interface WorkspaceSettings {
  syncHourMadrid: string;
  seoMonthlyBudgetUsd: number;
  dataforseoBalanceUsd: number | null;
  dataforseoBalanceAt: Date | null;
  aiSummariesEnabled: boolean;
}

export function createWorkspaceSettingsRepository(db: Database, workspaceId: string) {
  return {
    /** Sin fila, los valores por defecto. */
    async get(): Promise<WorkspaceSettings> {
      const [fila] = await db.select().from(workspaceSetting).where(eq(workspaceSetting.workspaceId, workspaceId));
      if (!fila) return { syncHourMadrid: DEFAULT_SYNC_HOUR_MADRID, seoMonthlyBudgetUsd: SEO_DEFAULT_MONTHLY_BUDGET_USD, dataforseoBalanceUsd: null, dataforseoBalanceAt: null, aiSummariesEnabled: true };
      return {
        syncHourMadrid: fila.syncHourMadrid,
        seoMonthlyBudgetUsd: Number(fila.seoMonthlyBudgetUsd),
        dataforseoBalanceUsd: fila.dataforseoBalanceUsd === null ? null : Number(fila.dataforseoBalanceUsd),
        dataforseoBalanceAt: fila.dataforseoBalanceAt,
        aiSummariesEnabled: fila.aiSummariesEnabled,
      };
    },

    async setSyncHourMadrid(hora: string): Promise<WorkspaceSettings> {
      const syncHourMadrid = syncHourSchema.parse(hora);
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, syncHourMadrid })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { syncHourMadrid, updatedAt: new Date() } });
      return this.get();
    },

    /** Presupuesto mensual de SEO en USD (0 apaga todo gasto). */
    async setSeoMonthlyBudgetUsd(valor: number): Promise<WorkspaceSettings> {
      const usd = seoBudgetSchema.parse(valor).toFixed(2);
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, seoMonthlyBudgetUsd: usd })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { seoMonthlyBudgetUsd: usd, updatedAt: new Date() } });
      return this.get();
    },

    /** Enciende o apaga los resúmenes por IA del espacio. */
    async setAiSummariesEnabled(activo: boolean): Promise<WorkspaceSettings> {
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, aiSummariesEnabled: activo })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { aiSummariesEnabled: activo, updatedAt: new Date() } });
      return this.get();
    },

    /** Guarda el saldo de DataForSEO leído de `user_data` y cuándo se leyó. */
    async setDataforseoBalance(saldoUsd: number, leidoEn: Date): Promise<void> {
      const saldo = saldoUsd.toFixed(4);
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, dataforseoBalanceUsd: saldo, dataforseoBalanceAt: leidoEn })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { dataforseoBalanceUsd: saldo, dataforseoBalanceAt: leidoEn, updatedAt: new Date() } });
    },
  };
}

/**
 * Programación de lectura de todos los espacios con alguna web, con su hora de Madrid (la de por defecto
 * si no hay ajuste). Lado del trabajador, entre espacios por diseño.
 */
export async function listWorkspaceSchedules(db: Database): Promise<{ workspaceId: string; syncHourMadrid: string }[]> {
  const filas = await db
    .select({ workspaceId: organization.id, syncHourMadrid: sql<string | null>`${workspaceSetting.syncHourMadrid}` })
    .from(organization)
    .leftJoin(workspaceSetting, eq(workspaceSetting.workspaceId, organization.id))
    .where(exists(db.select({ uno: sql`1` }).from(site).where(eq(site.workspaceId, organization.id))));
  return filas.map((f) => ({ workspaceId: f.workspaceId, syncHourMadrid: f.syncHourMadrid ?? DEFAULT_SYNC_HOUR_MADRID }));
}
