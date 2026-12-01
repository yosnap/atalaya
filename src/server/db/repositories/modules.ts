import { and, eq } from "drizzle-orm";
import type { Database } from "../connection";
import { siteModule, workspaceModule, type ModuleName } from "../schema/core";

export interface ModuleScope {
  workspaceId: string;
  /** Sin web, solo se mira el interruptor del espacio. */
  siteId?: string;
  module: ModuleName;
}

/**
 * Única función que decide si un módulo está activo: lo está solo si el interruptor del
 * espacio Y el de la web están encendidos. Sin fila, o apagado, el módulo está apagado.
 */
export async function isModuleActive(db: Database, scope: ModuleScope): Promise<boolean> {
  const [espacio] = await db
    .select({ enabled: workspaceModule.enabled })
    .from(workspaceModule)
    .where(and(eq(workspaceModule.workspaceId, scope.workspaceId), eq(workspaceModule.module, scope.module)));
  if (!espacio?.enabled) return false;
  if (!scope.siteId) return true;

  const [web] = await db
    .select({ enabled: siteModule.enabled })
    .from(siteModule)
    .where(
      and(
        eq(siteModule.workspaceId, scope.workspaceId),
        eq(siteModule.siteId, scope.siteId),
        eq(siteModule.module, scope.module),
      ),
    );
  return web?.enabled === true;
}

export function createModulesRepository(db: Database, workspaceId: string) {
  return {
    isActive: (module: ModuleName, siteId?: string) => isModuleActive(db, { workspaceId, siteId, module }),

    async setForWorkspace(module: ModuleName, enabled: boolean): Promise<void> {
      await db
        .insert(workspaceModule)
        .values({ workspaceId, module, enabled })
        .onConflictDoUpdate({ target: [workspaceModule.workspaceId, workspaceModule.module], set: { enabled } });
    },

    async setForSite(siteId: string, module: ModuleName, enabled: boolean): Promise<void> {
      await db
        .insert(siteModule)
        .values({ workspaceId, siteId, module, enabled })
        .onConflictDoUpdate({ target: [siteModule.siteId, siteModule.module], set: { enabled } });
    },
  };
}
