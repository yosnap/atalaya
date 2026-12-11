import { and, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "../db";
import { gscQueryEnrichment } from "../db/schema";
import type { EnriquecimientoGsc } from "../../shared/search-console-ui";
import { ENRIQUECER_PAIS, type ConsultaEnriquecida } from "../sources/dataforseo/enriquecer";

/** Vigencia de un enriquecimiento: dentro de este plazo la consulta no se vuelve a pagar. */
export const ENRIQUECIMIENTO_VIGENCIA_MS = 30 * 24 * 3_600_000;

interface Ids {
  workspaceId: string;
  siteId: string;
}

/** Enriquecimientos vigentes de las consultas dadas (por espacio y web; nunca cruza organizaciones). */
export async function leerEnriquecimientos(db: Database, ids: Ids, consultas: readonly string[], ahora: Date = new Date()): Promise<Map<string, EnriquecimientoGsc>> {
  const resultado = new Map<string, EnriquecimientoGsc>();
  if (consultas.length === 0) return resultado;
  const filas = await db
    .select()
    .from(gscQueryEnrichment)
    .where(
      and(
        eq(gscQueryEnrichment.workspaceId, ids.workspaceId),
        eq(gscQueryEnrichment.siteId, ids.siteId),
        eq(gscQueryEnrichment.country, ENRIQUECER_PAIS),
        inArray(gscQueryEnrichment.keyword, [...consultas]),
        gt(gscQueryEnrichment.fetchedAt, new Date(ahora.getTime() - ENRIQUECIMIENTO_VIGENCIA_MS)),
      ),
    );
  for (const f of filas) {
    resultado.set(f.keyword, {
      volumen: f.volume,
      cpc: f.cpc === null ? null : Number(f.cpc),
      dificultad: f.keywordDifficulty,
      competencia: f.competition === null ? null : Number(f.competition),
      intencion: f.intent,
    });
  }
  return resultado;
}

export async function guardarEnriquecimientos(db: Database, ids: Ids, filas: readonly ConsultaEnriquecida[], ahora: Date = new Date()): Promise<void> {
  for (const f of filas) {
    const valores = {
      volume: f.volume,
      cpc: f.cpc === null ? null : f.cpc.toFixed(4),
      keywordDifficulty: f.keywordDifficulty,
      competition: f.competition === null ? null : f.competition.toFixed(4),
      intent: f.intent,
      fetchedAt: ahora,
    };
    await db
      .insert(gscQueryEnrichment)
      .values({ workspaceId: ids.workspaceId, siteId: ids.siteId, keyword: f.keyword.slice(0, 200), country: ENRIQUECER_PAIS, ...valores })
      .onConflictDoUpdate({ target: [gscQueryEnrichment.workspaceId, gscQueryEnrichment.siteId, gscQueryEnrichment.keyword, gscQueryEnrichment.country], set: valores });
  }
}
