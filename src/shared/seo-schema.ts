import { z } from "zod";
import { SEO_KEYWORD_MAX_LENGTH } from "./seo";

/** Alta individual de una palabra clave. */
export const seoKeywordInputSchema = z.strictObject({
  siteId: z.uuid(),
  keyword: z.string().trim().min(1, "Escribe una palabra clave").max(SEO_KEYWORD_MAX_LENGTH, `Como máximo ${SEO_KEYWORD_MAX_LENGTH} caracteres`),
});

/** Alta en bloque: una palabra por línea. */
export const seoKeywordsBulkSchema = z.strictObject({
  siteId: z.uuid(),
  texto: z.string().min(1, "Escribe al menos una palabra clave").max(40_000, "El texto es demasiado largo"),
});

export type SeoKeywordInput = z.infer<typeof seoKeywordInputSchema>;
export type SeoKeywordsBulkInput = z.infer<typeof seoKeywordsBulkSchema>;

export type SeoLineStatus = "añadida" | "reactivada" | "duplicada" | "invalida" | "tope";

/** Resultado de una línea del alta en bloque, para mostrar el aviso junto a esa línea. */
export interface SeoLineResult {
  /** Número de línea (desde 1) del texto enviado. */
  line: number;
  /** Texto de la línea tal como llegó, recortado. */
  text: string;
  status: SeoLineStatus;
  /** Mensaje para la persona; ausente si la línea se añadió sin más. */
  message?: string;
}
