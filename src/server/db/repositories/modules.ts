import { and, eq } from "drizzle-orm";
import type { Database } from "../connection";
import { createSeoFeaturesRepository } from "./seo-features";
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

    /** Módulos activos de cada web (interruptor del espacio y de la web encendidos), por id de web. */
    async listActiveBySite(): Promise<Map<string, ModuleName[]>> {
      const filas = await db
        .select({ siteId: siteModule.siteId, module: siteModule.module })
        .from(siteModule)
        .innerJoin(
          workspaceModule,
          and(eq(workspaceModule.workspaceId, siteModule.workspaceId), eq(workspaceModule.module, siteModule.module)),
        )
        .where(
          and(
            eq(siteModule.workspaceId, workspaceId),
            eq(siteModule.enabled, true),
            eq(workspaceModule.enabled, true),
          ),
        );
      const porWeb = new Map<string, ModuleName[]>();
      for (const fila of filas) porWeb.set(fila.siteId, [...(porWeb.get(fila.siteId) ?? []), fila.module]);
      return porWeb;
    },

    /** Módulos encendidos en el espacio, mire donde mire la web. */
    async listEnabledForWorkspace(): Promise<Set<ModuleName>> {
      const filas = await db
        .select({ module: workspaceModule.module })
        .from(workspaceModule)
        .where(and(eq(workspaceModule.workspaceId, workspaceId), eq(workspaceModule.enabled, true)));
      return new Set(filas.map((f) => f.module as ModuleName));
    },

    /** Módulos encendidos en una web concreta. */
    async listEnabledForSite(siteId: string): Promise<Set<ModuleName>> {
      const filas = await db
        .select({ module: siteModule.module })
        .from(siteModule)
        .where(and(eq(siteModule.workspaceId, workspaceId), eq(siteModule.siteId, siteId), eq(siteModule.enabled, true)));
      return new Set(filas.map((f) => f.module as ModuleName));
    },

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
      // Al activar SEO en una web se encienden las funciones de pago que falten; las que ya existen no se tocan.
      if (module === "seo" && enabled) await createSeoFeaturesRepository(db, workspaceId).enableMissing(siteId);
    },
  };
}
