import type { CwvMiniUi } from "../../shared/descripcion-general";

/**
 * Las `n` páginas vigiladas con peor lectura de Core Web Vitals: puntuación más baja primero y, a igual puntuación, LCP más alto.
 * Las que no tienen puntuación van detrás de las que sí la tienen, y la URL desempata para que el orden sea estable.
 */
export function peoresCwv(lecturas: readonly CwvMiniUi[], n: number): CwvMiniUi[] {
  const orden = (a: number | null, b: number | null, sentido: 1 | -1) => (a === null && b === null ? 0 : a === null ? 1 : b === null ? -1 : (a - b) * sentido);
  return [...lecturas].sort((x, y) => orden(x.score, y.score, 1) || orden(x.lcpMs, y.lcpMs, -1) || x.url.localeCompare(y.url)).slice(0, n);
}
