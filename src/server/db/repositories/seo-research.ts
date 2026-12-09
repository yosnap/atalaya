import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { seoKeywordResearch } from "../schema/seo";

/** Filas que se guardan por investigación: el lote nunca pasa de aquí (lo impone también el cliente Labs). */
export const INVESTIGACION_MAX_FILAS = 200;
/** Histórico de filas por web: al insertar se poda lo más antiguo hasta este total. */
export const INVESTIGACION_MAX_FILAS_POR_WEB = 500;
/** Investigaciones (runs) por página en el listado. */
export const INVESTIGACION_RUNS_POR_PAGINA = 10;

export interface FilaInvestigadaInput {
  keyword: string;
  volume?: number | null;
  competition?: number | null;
  cpc?: number | null;
  source: string;
}

export interface RunResumen {
  runId: string;
  seed: string;
  researchedAt: Date;
  filas: number;
}

/**
 * Repositorio de investigaciones de palabras clave (tramo B de la fase 7): histórico a demanda
 * guardado por web. El rol de web tiene DELETE aquí solo para podar el histórico.
 */
export function createSeoResearchRepository(db: Database, workspaceId: string) {
  /**
   * Guarda el lote de una investigación y poda el histórico de la web hasta
   * `INVESTIGACION_MAX_FILAS_POR_WEB` filas. Lote vacío: no escribe nada.
   */
  async function guardarInvestigacion(input: {
    siteId: string;
    runId: string;
    seed: string;
    researchedAt?: Date;
    filas: readonly FilaInvestigadaInput[];
  }): Promise<void> {
    if (input.filas.length > INVESTIGACION_MAX_FILAS) throw new RangeError("El lote supera el máximo de filas por investigación.");
    if (input.filas.length === 0) return;
    const researchedAt = input.researchedAt ?? new Date();
    await db.transaction(async (tx) => {
      await tx
        .insert(seoKeywordResearch)
        .values(
          input.filas.map((fila) => ({
            workspaceId,
            siteId: input.siteId,
            runId: input.runId,
            seed: input.seed,
            keyword: fila.keyword,
            volume: fila.volume ?? null,
            competition: fila.competition === undefined || fila.competition === null ? null : fila.competition.toFixed(4),
            cpc: fila.cpc === undefined || fila.cpc === null ? null : fila.cpc.toFixed(4),
            source: fila.source,
            researchedAt,
          })),
        );
      await tx.execute(sql`
        delete from ${seoKeywordResearch}
        where ${seoKeywordResearch.workspaceId} = ${workspaceId}
          and ${seoKeywordResearch.siteId} = ${input.siteId}
          and ${seoKeywordResearch.id} in (
            select ${seoKeywordResearch.id}
            from ${seoKeywordResearch}
            where ${seoKeywordResearch.workspaceId} = ${workspaceId}
              and ${seoKeywordResearch.siteId} = ${input.siteId}
            order by ${seoKeywordResearch.researchedAt} desc, ${seoKeywordResearch.id} desc
            offset ${INVESTIGACION_MAX_FILAS_POR_WEB}
          )`);
    });
  }

  /** Investigaciones de la web, más reciente primero, paginadas. */
  async function listarRuns(siteId: string, pagina: number): Promise<{ runs: RunResumen[]; total: number }> {
    const porPagina = INVESTIGACION_RUNS_POR_PAGINA;
    const filas = await db
      .select({
        runId: seoKeywordResearch.runId,
        seed: seoKeywordResearch.seed,
        researchedAt: sql<Date>`min(${seoKeywordResearch.researchedAt})`,
        filas: sql<number>`count(*)`,
      })
      .from(seoKeywordResearch)
      .where(and(eq(seoKeywordResearch.workspaceId, workspaceId), eq(seoKeywordResearch.siteId, siteId)))
      .groupBy(seoKeywordResearch.runId, seoKeywordResearch.seed)
      .orderBy(desc(sql`min(${seoKeywordResearch.researchedAt})`))
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);
    // El `min()` en SQL crudo no lleva el mapeo de tipo: se convierte a Date aquí.
    const runs = filas.map((f) => ({ ...f, filas: Number(f.filas), researchedAt: f.researchedAt instanceof Date ? f.researchedAt : new Date(String(f.researchedAt)) }));
    const totales = await db
      .select({ total: sql<number>`count(distinct (${seoKeywordResearch.runId}))` })
      .from(seoKeywordResearch)
      .where(and(eq(seoKeywordResearch.workspaceId, workspaceId), eq(seoKeywordResearch.siteId, siteId)));
    return { runs, total: Number(totales[0]?.total ?? 0) };
  }

  /** Filas de una investigación concreta, por volumen descendente. */
  async function listarFilas(runId: string, siteId: string): Promise<(typeof seoKeywordResearch.$inferSelect)[]> {
    return db
      .select()
      .from(seoKeywordResearch)
      .where(and(eq(seoKeywordResearch.workspaceId, workspaceId), eq(seoKeywordResearch.siteId, siteId), eq(seoKeywordResearch.runId, runId)))
      .orderBy(sql`${seoKeywordResearch.volume} desc nulls last, ${seoKeywordResearch.keyword}`);
  }

  /** Una fila concreta del histórico, restringida a la web; nula si no existe o es de otra. */
  async function obtenerFila(filaId: string, siteId: string): Promise<(typeof seoKeywordResearch.$inferSelect) | null> {
    const [fila] = await db
      .select()
      .from(seoKeywordResearch)
      .where(and(eq(seoKeywordResearch.workspaceId, workspaceId), eq(seoKeywordResearch.siteId, siteId), eq(seoKeywordResearch.id, filaId)))
      .limit(1);
    return fila ?? null;
  }

  /** Marca la fila como promocionada a seguimiento con la clave creada; si ya estaba marcada, no la pisa. */
  async function marcarPromovida(filaId: string, keywordId: string): Promise<void> {
    await db
      .update(seoKeywordResearch)
      .set({ promotedKeywordId: keywordId })
      .where(and(eq(seoKeywordResearch.workspaceId, workspaceId), eq(seoKeywordResearch.id, filaId), sql`${seoKeywordResearch.promotedKeywordId} is null`));
  }

  return { guardarInvestigacion, listarRuns, listarFilas, obtenerFila, marcarPromovida };
}

export type SeoResearchRepository = ReturnType<typeof createSeoResearchRepository>;