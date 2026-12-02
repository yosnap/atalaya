import { and, desc, eq, gte, lte } from "drizzle-orm";
import type { Database } from "../connection";
import { seoRank } from "../schema/seo";

export interface SeoRankInput {
  siteId: string;
  keywordId: string;
  date: string;
  /** Nula si el dominio no aparece entre los 20 primeros resultados. */
  position: number | null;
  url: string | null;
  serpFeatures: string[];
}

export interface SeoRankRow extends SeoRankInput {
  id: string;
  checkedAt: Date;
}

/** Posiciones diarias de las palabras clave; todo filtra por espacio de trabajo. */
export function createSeoRanksRepository(db: Database, workspaceId: string) {
  return {
    /** ¿Ya hay lectura de esa palabra ese día? Sirve para no repetir (ni pagar) una palabra en un reintento. */
    async exists(keywordId: string, date: string): Promise<boolean> {
      const filas = await db
        .select({ id: seoRank.id })
        .from(seoRank)
        .where(and(eq(seoRank.workspaceId, workspaceId), eq(seoRank.keywordId, keywordId), eq(seoRank.date, date)))
        .limit(1);
      return filas.length > 0;
    },

    /** Guarda la lectura del día; si ya existía, no la pisa. Devuelve si se insertó. */
    async record(entrada: SeoRankInput, checkedAt: Date = new Date()): Promise<boolean> {
      const filas = await db
        .insert(seoRank)
        .values({ workspaceId, ...entrada, checkedAt })
        .onConflictDoNothing({ target: [seoRank.keywordId, seoRank.date] })
        .returning({ id: seoRank.id });
      return filas.length > 0;
    },

    async list(siteId: string, desde: string, hasta: string, limit = 5000): Promise<SeoRankRow[]> {
      return db
        .select({
          id: seoRank.id,
          siteId: seoRank.siteId,
          keywordId: seoRank.keywordId,
          date: seoRank.date,
          position: seoRank.position,
          url: seoRank.url,
          serpFeatures: seoRank.serpFeatures,
          checkedAt: seoRank.checkedAt,
        })
        .from(seoRank)
        .where(and(eq(seoRank.workspaceId, workspaceId), eq(seoRank.siteId, siteId), gte(seoRank.date, desde), lte(seoRank.date, hasta)))
        .orderBy(desc(seoRank.date))
        .limit(limit);
    },
  };
}
