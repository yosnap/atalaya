import { and, eq } from "drizzle-orm";
import { SEO_FEATURES, type SeoFeature } from "../../../shared/seo";
import type { Database } from "../connection";
import { seoSiteFeature } from "../schema/seo";

export type SeoFeatureStates = Record<SeoFeature, boolean>;

/** Funciones que no se encienden solas al dar de alta el módulo SEO en una web. */
const FUNCIONES_APAGADAS_AL_NACER: readonly SeoFeature[] = ["geo"];

const todasApagadas = (): SeoFeatureStates => Object.fromEntries(SEO_FEATURES.map((f) => [f, false])) as SeoFeatureStates;

/** Interruptores de las funciones de pago por web. Sin fila, apagada. Toda consulta filtra por espacio. */
export function createSeoFeaturesRepository(db: Database, workspaceId: string) {
  return {
    /** Estado de las seis funciones de una web. */
    async get(siteId: string): Promise<SeoFeatureStates> {
      const filas = await db
        .select({ feature: seoSiteFeature.feature, enabled: seoSiteFeature.enabled })
        .from(seoSiteFeature)
        .where(and(eq(seoSiteFeature.workspaceId, workspaceId), eq(seoSiteFeature.siteId, siteId)));
      const estado = todasApagadas();
      for (const fila of filas) if ((SEO_FEATURES as readonly string[]).includes(fila.feature)) estado[fila.feature as SeoFeature] = fila.enabled;
      return estado;
    },

    async isEnabled(siteId: string, feature: SeoFeature): Promise<boolean> {
      const [fila] = await db
        .select({ enabled: seoSiteFeature.enabled })
        .from(seoSiteFeature)
        .where(and(eq(seoSiteFeature.workspaceId, workspaceId), eq(seoSiteFeature.siteId, siteId), eq(seoSiteFeature.feature, feature)));
      return fila?.enabled === true;
    },

    /**
     * Enciende o apaga una función y devuelve el valor anterior. El valor previo se lee con la fila bloqueada dentro de
     * la misma transacción que el upsert, para que dos cambios simultáneos registren cada uno el anterior correcto.
     */
    async set(siteId: string, feature: SeoFeature, enabled: boolean): Promise<{ previo: boolean }> {
      return db.transaction(async (tx) => {
        const [fila] = await tx
          .select({ enabled: seoSiteFeature.enabled })
          .from(seoSiteFeature)
          .where(and(eq(seoSiteFeature.workspaceId, workspaceId), eq(seoSiteFeature.siteId, siteId), eq(seoSiteFeature.feature, feature)))
          .for("update");
        await tx
          .insert(seoSiteFeature)
          .values({ workspaceId, siteId, feature, enabled })
          .onConflictDoUpdate({ target: [seoSiteFeature.siteId, seoSiteFeature.feature], set: { enabled, updatedAt: new Date() }, setWhere: eq(seoSiteFeature.workspaceId, workspaceId) });
        return { previo: fila?.enabled === true };
      });
    },

    /** Enciende las funciones que falten sin tocar las que ya existen (alta del módulo SEO en la web). `geo` nace apagada: es la única que cuesta sin que nadie lo pida. */
    async enableMissing(siteId: string): Promise<void> {
      await db
        .insert(seoSiteFeature)
        .values(SEO_FEATURES.filter((feature) => !FUNCIONES_APAGADAS_AL_NACER.includes(feature)).map((feature) => ({ workspaceId, siteId, feature, enabled: true })))
        .onConflictDoNothing({ target: [seoSiteFeature.siteId, seoSiteFeature.feature] });
    },
  };
}
export type SeoFeaturesRepository = ReturnType<typeof createSeoFeaturesRepository>;
