import { z } from "zod";
import { externo } from "./analytics-api-schema";
import { cursorParamSchema, limitSchema } from "./pagination";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "./seo";
import { addDays, dayInZone, isoDay } from "./sync-schema";

export { externo };

/** Aviso de las lecturas y escrituras del módulo SEO cuando está apagado. */
export const SEO_MODULE_OFF_WARNING = "El módulo «seo» está apagado para este espacio o esta web: no hay datos que mostrar.";

/** Problemas de una web: por estado y gravedad, paginados. */
export const seoIssuesQuerySchema = z.object({
  status: z.enum(SEO_ISSUE_STATUSES).optional(),
  severity: z.enum(SEO_ISSUE_SEVERITIES).optional(),
  limit: limitSchema,
  cursor: cursorParamSchema,
});

/** Tramo máximo que admiten las lecturas por rango: 16 meses, el mismo historial que conserva Search Console. */
export const SEO_RANGE_MAX_MONTHS = 16;

/** Campos de rango compartidos por la API y el MCP. */
export const seoRangeFields = { from: isoDay.optional(), to: isoDay.optional() };

/**
 * Valida que el rango no esté invertido y no pase de 16 meses. Si solo se da `from`, el final es hoy; si solo se
 * da `to`, el comienzo por defecto cae siempre dentro del tramo.
 */
export function seoRangeError(rango: { from?: string; to?: string }, ahora: Date = new Date()): string | undefined {
  const to = rango.to ?? dayInZone(ahora, "web:Europe/Madrid");
  if (!rango.from) return undefined;
  if (rango.from > to) return "El día inicial no puede ser posterior al final.";
  const limite = new Date(`${to}T00:00:00Z`);
  limite.setUTCMonth(limite.getUTCMonth() - SEO_RANGE_MAX_MONTHS);
  if (rango.from < addDays(limite.toISOString().slice(0, 10), 0)) return `El rango no puede pasar de ${SEO_RANGE_MAX_MONTHS} meses.`;
  return undefined;
}

/** Añade la validación del rango a un esquema con `from` y `to`; el error se asocia al campo `from`. */
export const conRangoValido = <T extends z.ZodType<{ from?: string; to?: string }>>(esquema: T) =>
  esquema.refine((r) => seoRangeError(r) === undefined, { path: ["from"], error: (i) => seoRangeError(i.input as { from?: string; to?: string }) ?? "Rango no válido." });

/** Rango de días de las posiciones y de Search Console; por defecto, los últimos 28 días. */
export const seoRangeQuerySchema = conRangoValido(z.object(seoRangeFields));

/** Alta de una palabra clave desde la API: la web va en la ruta. */
export const seoKeywordBodySchema = z.strictObject({ keyword: z.string().min(1, "Escribe una palabra clave").max(40_000) });

export const seoKeywordsQuerySchema = z.object({ inactive: z.enum(["true", "false"]).optional().transform((v) => v === "true") });
