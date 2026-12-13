import type { SeoCostKind } from "../../shared/seo";

/**
 * Precios de DataForSEO comprobados en su documentación oficial, en USD:
 * - SERP orgánico en vivo, modo regular: 0,002 por SERP de 10 resultados; con profundidad 20 son 2 SERP, es decir 0,004 por palabra.
 * - On-Page (página oficial, 10/12/2026): 0,00015 por página rastreada sin JavaScript y 0,0015 con JavaScript (renderizado);
 *   cargar recursos (`load_resources`) suma 0,0003 por página (0,00045 en total sin JavaScript).
 * - `user_data` (saldo) es gratuita.
 * - Búsqueda avanzada (verificados el 04/12/2026 en dataforseo.com/pricing/*, informe
 *   `plans/reports/`, precios de Labs y Keywords Data):
 *   - Labs Google (cualquier endpoint vivo de `/dataforseo_labs/google/`, salvo las excepciones históricas no usadas): 0,012 por tarea + 0,00012 por ítem.
 *   - Keywords Data Google Ads en vivo: 0,09 por tarea (hasta 1.000 palabras por tarea).
 *   - AI Optimization · LLM Responses en cola estándar: 0,0002 por tarea + 0,01 de prepago que cubre la tarifa del LLM;
 *     si la tarifa es menor que el prepago se devuelve la diferencia y si la tarea no termina en 72 h se devuelve el prepago.
 * Las estimaciones de abajo llevan un margen del 20 % sobre el precio de lista para que el coste real
 * no supere casi nunca lo reservado; lo que sobre se libera al confirmar con el coste real.
 */
export const DATAFORSEO_PRICES = {
  serpPerKeywordUsd: 0.004,
  onPagePerPageUsd: 0.00015,
  onPagePerPageJsUsd: 0.0015,
  /** Suplemento por página de `load_resources`, que habilita `/links` y `/resources`. */
  onPageResourcesPerPageUsd: 0.0003,
  /** Labs Google: precio por tarea en vivo (cualquier endpoint salvo las excepciones históricas). */
  labsTaskUsd: 0.012,
  /** Labs Google: precio por ítem (fila) devuelta. */
  labsItemUsd: 0.00012,
  /** Keywords Data Google Ads en vivo, por tarea (hasta 1.000 palabras). */
  keywordsDataLiveTaskUsd: 0.09,
  /** Backlinks API (verificado el 09/12/2026): precio por tarea y por fila devuelta (máximo 1.000 filas). */
  backlinksTaskUsd: 0.024,
  backlinksRowUsd: 0.000036,
  /** LLM Responses cola estándar: precio por tarea. */
  llmTaskUsd: 0.0002,
  /** LLM Responses cola estándar: prepago que cubre la tarifa del LLM (se reconcilia con el coste real). */
  llmPrepayUsd: 0.01,
} as const;

const MARGEN = 1.2;
/** Reserva fija pequeña por tarea de auditoría (alta de la tarea y lecturas de resultados). */
const AUDIT_FIXED_USD = 0.01;

/** Redondea a 6 decimales, la precisión del libro de costes. */
export const redondearUsd = (valor: number): number => Math.round(valor * 1e6) / 1e6;

/** Estimación de una lectura diaria de posiciones: palabras activas por 0,004. */
export function estimateRanksUsd(keywords: number): number {
  if (!Number.isInteger(keywords) || keywords < 0) throw new RangeError("El número de palabras debe ser un entero no negativo.");
  return redondearUsd(keywords * DATAFORSEO_PRICES.serpPerKeywordUsd * MARGEN);
}

/** Estimación de una auditoría: páginas por el precio de la página (el de JavaScript si se renderiza) más un margen. */
export function estimateAuditUsd(maxPages: number, javascript: boolean, recursos = true): number {
  if (!Number.isInteger(maxPages) || maxPages < 0) throw new RangeError("El número de páginas debe ser un entero no negativo.");
  const porPagina = (javascript ? DATAFORSEO_PRICES.onPagePerPageJsUsd : DATAFORSEO_PRICES.onPagePerPageUsd) + (recursos ? DATAFORSEO_PRICES.onPageResourcesPerPageUsd : 0);
  return redondearUsd(maxPages * porPagina * MARGEN + AUDIT_FIXED_USD);
}

/**
 * Estimación de una pasada de investigación: dos llamadas a Labs (sugerencias y palabras relacionadas,
 * cada una con `itemsPorLlamada` ítems) más una de volumen de Keywords Data (una tarea cubre hasta 1.000 palabras).
 */
export function estimateResearchUsd(itemsPorLlamada: number): number {
  if (!Number.isInteger(itemsPorLlamada) || itemsPorLlamada < 0) throw new RangeError("El número de ítems debe ser un entero no negativo.");
  const labs = 2 * (DATAFORSEO_PRICES.labsTaskUsd + itemsPorLlamada * DATAFORSEO_PRICES.labsItemUsd);
  return redondearUsd(labs * MARGEN + DATAFORSEO_PRICES.keywordsDataLiveTaskUsd * MARGEN);
}

/**
 * Estimación de una llamada Labs en vivo (tarea fija + ítems al precio por ítem, con margen).
 * Se usa para reservar antes de la llamada; al confirmar se ajusta al coste real cobrado.
 */
export function estimateLabsCallUsd(items: number): number {
  if (!Number.isInteger(items) || items < 0) throw new RangeError("El número de ítems debe ser un entero no negativo.");
  return redondearUsd((DATAFORSEO_PRICES.labsTaskUsd + items * DATAFORSEO_PRICES.labsItemUsd) * MARGEN);
}

/** Estimación de una llamada de volumen de Keywords Data: tarea fija (cubre hasta 1.000 palabras), con margen. */
export function estimateSearchVolumeUsd(): number {
  return redondearUsd(DATAFORSEO_PRICES.keywordsDataLiveTaskUsd * MARGEN);
}

/** Estimación de una pasada de un competidor: una llamada a Labs con límite de `itemsPorCompetidor` palabras. */
export function estimateCompetitorUsd(itemsPorCompetidor: number): number {
  if (!Number.isInteger(itemsPorCompetidor) || itemsPorCompetidor < 0) throw new RangeError("El número de palabras debe ser un entero no negativo.");
  return redondearUsd((DATAFORSEO_PRICES.labsTaskUsd + itemsPorCompetidor * DATAFORSEO_PRICES.labsItemUsd) * MARGEN);
}

/** Estimación de una llamada de la API de Backlinks: tarea fija más `filas` filas, con margen. */
export function estimateBacklinksCallUsd(filas: number): number {
  if (!Number.isInteger(filas) || filas < 0) throw new RangeError("El número de filas debe ser un entero no negativo.");
  return redondearUsd((DATAFORSEO_PRICES.backlinksTaskUsd + filas * DATAFORSEO_PRICES.backlinksRowUsd) * MARGEN);
}

/** Estimación de la lectura mensual de backlinks de una web: resumen (1 fila) más dominios que enlazan (`filas`). */
export function estimateBacklinksUsd(filasDominios: number): number {
  return redondearUsd(estimateBacklinksCallUsd(1) + estimateBacklinksCallUsd(filasDominios));
}

/**
 * Estimación de una tarea de GEO (una pregunta × familia × semana): precio de la tarea más el prepago,
 * con margen. La tarifa real del LLM puede superar el prepago: se reconcilia al confirmar con el coste real.
 */
export function estimateLlmTaskUsd(): number {
  return redondearUsd((DATAFORSEO_PRICES.llmTaskUsd + DATAFORSEO_PRICES.llmPrepayUsd) * MARGEN);
}

export const estimateUsd = {
  posiciones: (keywords: number) => estimateRanksUsd(keywords),
  auditoria: (maxPages: number, javascript: boolean) => estimateAuditUsd(maxPages, javascript),
  investigacion: (itemsPorLlamada: number) => estimateResearchUsd(itemsPorLlamada),
  competidores: (itemsPorCompetidor: number) => estimateCompetitorUsd(itemsPorCompetidor),
  backlinks: (filasDominios: number) => estimateBacklinksUsd(filasDominios),
  llm: () => estimateLlmTaskUsd(),
} satisfies Record<SeoCostKind, (...args: never[]) => number>;
