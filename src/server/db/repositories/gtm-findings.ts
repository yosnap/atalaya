import { and, asc, count, eq, inArray } from "drizzle-orm";
import type { FindingSeverity } from "../../../shared/connection-sources";
import type { Database } from "../connection";
import { gtmFinding } from "../schema/analytics";
import { isModuleActive } from "./modules";

export interface GtmFindingInput {
  code: string;
  element: string;
  severity: FindingSeverity;
  elementName: string | null;
  /** Qué se comprobó y qué se encontró: el «por qué» del hallazgo. */
  detalle: string;
}

/** El nombre del elemento viene de GTM (texto externo): sale solo bajo `datosExternos`, nunca como campo propio. */
export interface GtmFindingSummary {
  id: string;
  siteId: string;
  code: string;
  element: string;
  severity: FindingSeverity;
  datosExternos: { nombre: string | null };
  /** Explicación del hallazgo, en claro. */
  detalle: string | null;
  firstDetectedAt: Date;
  lastDetectedAt: Date;
  resolved: boolean;
  resolvedAt: Date | null;
}

export function createGtmFindingsRepository(db: Database, workspaceId: string) {
  return {
    /**
     * Deja los hallazgos de una web iguales a lo detectado: los presentes se crean o se actualizan (misma
     * identidad `(código, elemento)`, mismo id) y los que ya no aparecen quedan `resuelto`. Con el módulo
     * apagado no escribe nada.
     */
    async reconcile(siteId: string, detectados: GtmFindingInput[], ahora = new Date()): Promise<{ written: number; resolved: number } | undefined> {
      if (!(await isModuleActive(db, { workspaceId, siteId, module: "analiticas" }))) return undefined;
      const unicos = [...new Map(detectados.map((d) => [`${d.code}|${d.element}`, d])).values()];
      return db.transaction(async (tx) => {
        for (const d of unicos) {
          await tx
            .insert(gtmFinding)
            .values({ workspaceId, siteId, code: d.code, element: d.element, elementName: d.elementName, detalle: d.detalle, severity: d.severity, firstDetectedAt: ahora, lastDetectedAt: ahora })
            .onConflictDoUpdate({
              target: [gtmFinding.siteId, gtmFinding.code, gtmFinding.element],
              set: { elementName: d.elementName, detalle: d.detalle, severity: d.severity, lastDetectedAt: ahora, resolved: false, resolvedAt: null },
            });
        }
        const claves = unicos.map((d) => `${d.code}|${d.element}`);
        const abiertos = await tx
          .select({ id: gtmFinding.id, code: gtmFinding.code, element: gtmFinding.element })
          .from(gtmFinding)
          .where(and(eq(gtmFinding.workspaceId, workspaceId), eq(gtmFinding.siteId, siteId), eq(gtmFinding.resolved, false)));
        const aResolver = abiertos.filter((a) => !claves.includes(`${a.code}|${a.element}`)).map((a) => a.id);
        if (aResolver.length > 0) {
          await tx.update(gtmFinding).set({ resolved: true, resolvedAt: ahora }).where(and(eq(gtmFinding.workspaceId, workspaceId), inArray(gtmFinding.id, aResolver)));
        }
        return { written: unicos.length, resolved: aResolver.length };
      });
    },

    /** Hallazgos abiertos de una web contados por gravedad, en una sola consulta agregada (sin traer filas). */
    async openCountsBySeverity(siteId: string): Promise<Partial<Record<FindingSeverity, number>>> {
      const filas = await db
        .select({ severity: gtmFinding.severity, total: count() })
        .from(gtmFinding)
        .where(and(eq(gtmFinding.workspaceId, workspaceId), eq(gtmFinding.siteId, siteId), eq(gtmFinding.resolved, false)))
        .groupBy(gtmFinding.severity);
      return Object.fromEntries(filas.map((f) => [f.severity, Number(f.total)]));
    },

    /** Hallazgos de una web; por defecto solo los abiertos. */
    async list(siteId: string, opciones: { includeResolved?: boolean } = {}): Promise<GtmFindingSummary[]> {
      const filas = await db
        .select()
        .from(gtmFinding)
        .where(and(eq(gtmFinding.workspaceId, workspaceId), eq(gtmFinding.siteId, siteId), opciones.includeResolved ? undefined : eq(gtmFinding.resolved, false)))
        .orderBy(asc(gtmFinding.code), asc(gtmFinding.element));
      return filas.map((f) => ({
        id: f.id, siteId: f.siteId, code: f.code, element: f.element, severity: f.severity as FindingSeverity,
        datosExternos: { nombre: f.elementName }, detalle: f.detalle, firstDetectedAt: f.firstDetectedAt, lastDetectedAt: f.lastDetectedAt,
        resolved: f.resolved, resolvedAt: f.resolvedAt,
      }));
    },
  };
}
