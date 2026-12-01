import { eq } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_SYNC_HOUR_MADRID } from "../../../shared/connection-sources";
import type { Database } from "../connection";
import { workspaceSetting } from "../schema/analytics";

export interface WorkspaceSettings {
  syncHourMadrid: string;
}

const horaSchema = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "La hora debe tener el formato HH:MM");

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
      const syncHourMadrid = horaSchema.parse(hora);
      await db
        .insert(workspaceSetting)
        .values({ workspaceId, syncHourMadrid })
        .onConflictDoUpdate({ target: workspaceSetting.workspaceId, set: { syncHourMadrid, updatedAt: new Date() } });
      return { syncHourMadrid };
    },
  };
}
