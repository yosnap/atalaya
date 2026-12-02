import { z } from "zod";
import { externo } from "./analytics-api-schema";
import { cursorParamSchema, limitSchema } from "./pagination";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "./seo";
import { isoDay } from "./sync-schema";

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

/** Rango de días de las posiciones y de Search Console; por defecto, los últimos 28 días. */
export const seoRangeQuerySchema = z.object({ from: isoDay.optional(), to: isoDay.optional() });

/** Alta de una palabra clave desde la API: la web va en la ruta. */
export const seoKeywordBodySchema = z.strictObject({ keyword: z.string().min(1, "Escribe una palabra clave").max(40_000) });

export const seoKeywordsQuerySchema = z.object({ inactive: z.enum(["true", "false"]).optional().transform((v) => v === "true") });
