import { z } from "zod";

/** Por qué una página no se puede indexar. Orden de prioridad: la primera causa que se cumple es la que se muestra. */
export const MOTIVOS_NO_INDEXABLE = ["estado-no-2xx", "bloqueada-robots", "noindex", "canonica-otra"] as const;
export type MotivoNoIndexable = (typeof MOTIVOS_NO_INDEXABLE)[number];

export const ETIQUETA_MOTIVO: Record<MotivoNoIndexable, string> = {
  "estado-no-2xx": "Respuesta que no es 2xx",
  "bloqueada-robots": "Bloqueada por robots.txt",
  noindex: "Marcada con noindex",
  "canonica-otra": "Canonical a otra URL",
};

export interface EntradaIndexabilidad {
  statusCode: number | null | undefined;
  canonicalOtra: boolean;
  /** Contenido de la etiqueta meta robots o de la cabecera X-Robots-Tag, si el proveedor lo entrega. */
  robots?: string | null;
  /** Claves de las comprobaciones del proveedor que se cumplen. */
  checks?: readonly string[];
}

export interface ResultadoIndexabilidad {
  /** `null` = desconocido (no hay estado de respuesta ni ninguna señal): no rompe nada y no se cuenta como no indexable. */
  indexable: boolean | null;
  motivo: MotivoNoIndexable | null;
}

/** Comprobaciones del proveedor que indican noindex o bloqueo por robots.txt (nombres laxos: se aceptan variantes). */
const CHECKS_NOINDEX = new Set(["is_noindex", "noindex", "no_index", "has_noindex"]);
const CHECKS_ROBOTS = new Set(["is_blocked_by_robots", "blocked_by_robots_txt", "is_robots_blocked", "robots_txt_blocked"]);

/**
 * Indexabilidad de una página a partir de lo que entrega el rastreo. Función pura y compartida por la auditoría (problemas)
 * y por el detalle del rastreador (columna guardada), para que las dos digan lo mismo de una página.
 */
export function evaluarIndexabilidad(e: EntradaIndexabilidad): ResultadoIndexabilidad {
  const checks = e.checks ?? [];
  const status = typeof e.statusCode === "number" ? e.statusCode : null;
  if (status !== null && (status < 200 || status > 299)) return { indexable: false, motivo: "estado-no-2xx" };
  if (checks.some((c) => CHECKS_ROBOTS.has(c))) return { indexable: false, motivo: "bloqueada-robots" };
  if (/\bnoindex\b|\bnone\b/i.test(e.robots ?? "") || checks.some((c) => CHECKS_NOINDEX.has(c))) return { indexable: false, motivo: "noindex" };
  if (e.canonicalOtra) return { indexable: false, motivo: "canonica-otra" };
  return status === null ? { indexable: null, motivo: null } : { indexable: true, motivo: null };
}

export const esMotivoNoIndexable = (valor: unknown): valor is MotivoNoIndexable => typeof valor === "string" && (MOTIVOS_NO_INDEXABLE as readonly string[]).includes(valor);
export const MOTIVOS_SCHEMA = z.enum(MOTIVOS_NO_INDEXABLE);
