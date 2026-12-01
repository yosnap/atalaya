import { z } from "zod";
import { containsNul } from "./nul";

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 50;

/** `limit` de la query string: entero entre 1 y 100. Un valor fuera de rango se rechaza, no se recorta. */
export const limitSchema = z.coerce
  .number({ error: "El límite debe ser un número entero" })
  .int("El límite debe ser un número entero")
  .min(1, "El límite mínimo es 1")
  .max(MAX_PAGE_SIZE, `El límite máximo es ${MAX_PAGE_SIZE}`)
  .default(DEFAULT_PAGE_SIZE);

/** Cursor opaco: JSON en base64url. No es un secreto; solo evita que el cliente dependa de su forma. */
export function encodeCursor(valor: unknown): string {
  return Buffer.from(JSON.stringify(valor), "utf8").toString("base64url");
}

/** Decodifica y valida un cursor. Devuelve `undefined` si no es un cursor válido para el esquema. */
export function decodeCursor<T>(cursor: string, schema: z.ZodType<T>): T | undefined {
  try {
    const bruto: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const resultado = schema.safeParse(bruto);
    return resultado.success && !containsNul(resultado.data) ? resultado.data : undefined;
  } catch {
    return undefined;
  }
}

/** Esquema de la query para un cursor: texto opcional, que se valida contra su forma al usarlo. */
export const cursorParamSchema = z.string().min(1).max(1024, "El cursor no es válido").optional();

export interface Page<T> {
  items: T[];
  /** Cursor para pedir la página siguiente, o `null` si no hay más. */
  nextCursor: string | null;
}
