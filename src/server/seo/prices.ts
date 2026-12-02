import type { SeoCostKind } from "../../shared/seo";

/**
 * Precios de DataForSEO comprobados en su documentación oficial (02/12/2026), en USD:
 * - SERP orgánico en vivo, modo regular: 0,002 por SERP de 10 resultados; con profundidad 20 son 2 SERP, es decir 0,004 por palabra.
 * - On-Page: 0,000125 por página rastreada sin JavaScript y 0,00125 con JavaScript (renderizado).
 * - `user_data` (saldo) es gratuita.
 * Las estimaciones de abajo llevan un margen del 20 % sobre el precio de lista para que el coste real
 * no supere casi nunca lo reservado; lo que sobre se libera al confirmar con el coste real.
 */
export const DATAFORSEO_PRICES = {
  serpPerKeywordUsd: 0.004,
  onPagePerPageUsd: 0.000125,
  onPagePerPageJsUsd: 0.00125,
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
export function estimateAuditUsd(maxPages: number, javascript: boolean): number {
  if (!Number.isInteger(maxPages) || maxPages < 0) throw new RangeError("El número de páginas debe ser un entero no negativo.");
  const porPagina = javascript ? DATAFORSEO_PRICES.onPagePerPageJsUsd : DATAFORSEO_PRICES.onPagePerPageUsd;
  return redondearUsd(maxPages * porPagina * MARGEN + AUDIT_FIXED_USD);
}

export const estimateUsd = {
  posiciones: (keywords: number) => estimateRanksUsd(keywords),
  auditoria: (maxPages: number, javascript: boolean) => estimateAuditUsd(maxPages, javascript),
} satisfies Record<SeoCostKind, unknown>;
