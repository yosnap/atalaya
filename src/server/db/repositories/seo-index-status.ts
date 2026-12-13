import { and, asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { seoUrlIndexStatus } from "../schema/seo";

export interface IndexStatusRow {
  url: string;
  verdict: string | null;
  coverageState: string | null;
  indexed: boolean | null;
  requestedAt: Date | null;
  inspectedAt: Date | null;
  attempts: number;
  lastError: string | null;
}

/** Intentos fallidos seguidos tras los que una URL pedida se deja de inspeccionar. */
export const INSPECCION_INTENTOS_MAX = 3;

export interface IndexInspectionInput {
  url: string;
  verdict: string;
  coverageState: string | null;
  indexed: boolean;
  inspectedAt: Date;
}

const columnas = {
  url: seoUrlIndexStatus.url,
  verdict: seoUrlIndexStatus.verdict,
  coverageState: seoUrlIndexStatus.coverageState,
  indexed: seoUrlIndexStatus.indexed,
  requestedAt: seoUrlIndexStatus.requestedAt,
  inspectedAt: seoUrlIndexStatus.inspectedAt,
  attempts: seoUrlIndexStatus.attempts,
  lastError: seoUrlIndexStatus.lastError,
};

/** Estado de indexación por URL; todo filtra por espacio de trabajo y web. */
export function createSeoIndexStatusRepository(db: Database, workspaceId: string) {
  const delSitio = (siteId: string) => and(eq(seoUrlIndexStatus.workspaceId, workspaceId), eq(seoUrlIndexStatus.siteId, siteId));
  return {
    async list(siteId: string, limit = 500): Promise<IndexStatusRow[]> {
      return db.select(columnas).from(seoUrlIndexStatus).where(delSitio(siteId)).orderBy(asc(seoUrlIndexStatus.url)).limit(limit);
    },

    /** Guarda el resultado de una inspección y vacía la petición pendiente de esa URL. */
    async recordInspection(siteId: string, entrada: IndexInspectionInput): Promise<void> {
      const valores = { verdict: entrada.verdict.slice(0, 50), coverageState: entrada.coverageState?.slice(0, 300) ?? null, indexed: entrada.indexed, inspectedAt: entrada.inspectedAt, requestedAt: null, attempts: 0, lastError: null, updatedAt: entrada.inspectedAt };
      await db
        .insert(seoUrlIndexStatus)
        .values({ workspaceId, siteId, url: entrada.url, ...valores })
        .onConflictDoUpdate({ target: [seoUrlIndexStatus.siteId, seoUrlIndexStatus.url], set: valores, setWhere: eq(seoUrlIndexStatus.workspaceId, workspaceId) });
    },

    /**
     * Anota un fallo de inspección. Cuenta el intento y, al llegar al tope, vacía la petición para que deje de gastar
     * cuota; el error queda guardado y la tabla lo enseña como fallo. Devuelve `true` si se agotaron los intentos.
     */
    async recordFailure(siteId: string, url: string, mensaje: string, ahora: Date): Promise<boolean> {
      const error = mensaje.replace(/\s+/g, " ").slice(0, 300);
      const [fila] = await db
        .insert(seoUrlIndexStatus)
        .values({ workspaceId, siteId, url, attempts: 1, lastError: error })
        .onConflictDoUpdate({
          target: [seoUrlIndexStatus.siteId, seoUrlIndexStatus.url],
          set: {
            attempts: sql`${seoUrlIndexStatus.attempts} + 1`,
            lastError: error,
            requestedAt: sql`case when ${seoUrlIndexStatus.attempts} + 1 >= ${INSPECCION_INTENTOS_MAX} then null else ${seoUrlIndexStatus.requestedAt} end`,
            updatedAt: ahora,
          },
          setWhere: eq(seoUrlIndexStatus.workspaceId, workspaceId),
        })
        .returning({ attempts: seoUrlIndexStatus.attempts });
      return (fila?.attempts ?? 0) >= INSPECCION_INTENTOS_MAX;
    },

    /**
     * Marca una URL para que el trabajador la inspeccione en su próxima pasada. No inspecciona nada: solo escribe la
     * petición, así que pulsarlo no gasta cuota desde la web. Devuelve `false` si la URL ya estaba pedida.
     */
    async requestInspection(siteId: string, url: string, ahora: Date): Promise<boolean> {
      const [previa] = await db.select({ requestedAt: seoUrlIndexStatus.requestedAt }).from(seoUrlIndexStatus).where(and(delSitio(siteId), eq(seoUrlIndexStatus.url, url)));
      if (previa?.requestedAt) return false;
      await db
        .insert(seoUrlIndexStatus)
        .values({ workspaceId, siteId, url, requestedAt: ahora })
        .onConflictDoUpdate({ target: [seoUrlIndexStatus.siteId, seoUrlIndexStatus.url], set: { requestedAt: ahora, attempts: 0, lastError: null, updatedAt: ahora }, setWhere: eq(seoUrlIndexStatus.workspaceId, workspaceId) });
      return true;
    },

    async countRequested(siteId: string): Promise<number> {
      const [fila] = await db.select({ n: count() }).from(seoUrlIndexStatus).where(and(delSitio(siteId), isNotNull(seoUrlIndexStatus.requestedAt)));
      return fila?.n ?? 0;
    },

    /** URLs pedidas desde la web, las más antiguas primero. */
    async requestedUrls(siteId: string, limit: number): Promise<string[]> {
      const filas = await db.select({ url: seoUrlIndexStatus.url }).from(seoUrlIndexStatus).where(and(delSitio(siteId), isNotNull(seoUrlIndexStatus.requestedAt))).orderBy(asc(seoUrlIndexStatus.requestedAt)).limit(limit);
      return filas.map((f) => f.url);
    },

    /** Estado de un conjunto de URLs (las que no existan no salen). */
    async byUrls(siteId: string, urls: readonly string[]): Promise<IndexStatusRow[]> {
      if (urls.length === 0) return [];
      return db.select(columnas).from(seoUrlIndexStatus).where(and(delSitio(siteId), inArray(seoUrlIndexStatus.url, [...urls]))).orderBy(desc(sql`${seoUrlIndexStatus.updatedAt}`));
    },
  };
}
