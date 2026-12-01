import { eq, exists, sql } from "drizzle-orm";
import { DEFAULT_SYNC_HOUR_MADRID } from "../../../shared/connection-sources";
import { syncHourSchema } from "../../../shared/sync-schema";
import type { Database } from "../connection";
import { workspaceSetting } from "../schema/analytics";
import { organization } from "../schema/auth";
import { site } from "../schema/core";

export interface WorkspaceSettings {
  syncHourMadrid: string;
}

export function createWorkspaceSettingsRepository(db: Database, workspaceId: string) {
  return {
    /** Sin fila, los valores por defecto. */
    async get(): Promise<WorkspaceSettings> {
      const [fila] = await db
        .select({ syncHourMadrid: workspaceSetting.syncHourMadrid })
        .from(workspaceSetting)
        .where(eq(workspaceSetting.workspaceId, workspaceId));
      return fila ?? { syncHourMadrid: DEFAULT_SYNC_HOUR_MADRID };
    },

    async setSyncHourMadrid(hora: string): Promise<WorkspaceSettings> {
      const syncHourMadrid = syncHourSchema.parse(hora);
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, syncHourMadrid })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { syncHourMadrid, updatedAt: new Date() } });
      return { syncHourMadrid };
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
