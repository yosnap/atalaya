import { z } from "zod";

/** Máximo de reglas activas por web y de caracteres por patrón. */
export const EXCLUSIONES_MAX_POR_WEB = 100;
export const EXCLUSION_LARGO_MAX = 200;

/**
 * Patrón de ruta: empieza por `/`, sin espacios ni `?` ni `#`, y solo admite un `*` y solo al final (prefijo).
 * Se rechaza `/*` (excluiría toda la web) y se normaliza a minúsculas. Mismo esquema en cliente y servidor.
 */
export const patronExclusionSchema = z
  .string()
  .trim()
  .min(1, "Escribe una ruta, por ejemplo /aviso-legal o /recursos/r/*.")
  .max(EXCLUSION_LARGO_MAX, `El patrón admite como mucho ${EXCLUSION_LARGO_MAX} caracteres.`)
  .refine((v) => v.startsWith("/"), "La ruta debe empezar por /, por ejemplo /aviso-legal.")
  .refine((v) => !/[\s?#]/.test(v), "La ruta no puede llevar espacios, ? ni #: solo el camino de la URL.")
  .refine((v) => (v.match(/\*/g) ?? []).length === 0 || (v.endsWith("*") && (v.match(/\*/g) ?? []).length === 1), "Solo se admite un * y al final de la ruta, por ejemplo /recursos/r/*.")
  .refine((v) => v !== "/*", "«/*» excluiría todo el contenido de la web. Escribe una ruta más concreta, por ejemplo /recursos/r/*.")
  // La coincidencia no distingue mayúsculas, así que /Aviso y /aviso son la misma regla: se guarda siempre en minúsculas.
  .transform((v) => (v.length > 1 && !v.endsWith("*") ? v.replace(/\/+$/, "") || "/" : v).toLowerCase());

/** Ruta (sin esquema, dominio, consulta ni ancla) de una URL absoluta; para una ruta suelta devuelve ella misma. */
export function rutaDeUrl(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url.startsWith("/") ? url.split(/[?#]/)[0]! : `/${url}`;
  }
}

const sinBarraFinal = (ruta: string): string => (ruta.length > 1 ? ruta.replace(/\/+$/, "") || "/" : ruta);

/** ¿La ruta cumple el patrón? Exacto (sin distinguir la barra final) o prefijo con `*` final. Sin distinguir mayúsculas. */
export function coincidePatron(patron: string, ruta: string): boolean {
  const p = patron.toLowerCase();
  const r = ruta.toLowerCase();
  if (p.endsWith("*")) return r.startsWith(p.slice(0, -1));
  return sinBarraFinal(r) === sinBarraFinal(p);
}

/** ¿Alguna regla excluye esta URL? */
export function estaExcluida(patrones: readonly string[], url: string): boolean {
  if (patrones.length === 0) return false;
  const ruta = rutaDeUrl(url);
  return patrones.some((p) => coincidePatron(p, ruta));
}

/** Rutas de páginas legales habituales que se sugieren como exclusión. */
export const RUTAS_LEGALES = [
  "/aviso-legal",
  "/privacidad",
  "/politica-de-privacidad",
  "/politica-privacidad",
  "/cookies",
  "/politica-de-cookies",
  "/politica-cookies",
  "/terminos",
  "/terminos-y-condiciones",
  "/terminos-de-uso",
  "/condiciones",
  "/condiciones-de-uso",
  "/condiciones-generales",
] as const;

/** De las rutas rastreadas, las legales conocidas que existen (ordenadas y sin repetir). */
export function sugerirLegales(rutasRastreadas: readonly string[]): string[] {
  const existentes = new Set(rutasRastreadas.map((r) => sinBarraFinal(r.toLowerCase())));
  return RUTAS_LEGALES.filter((r) => existentes.has(r));
}
