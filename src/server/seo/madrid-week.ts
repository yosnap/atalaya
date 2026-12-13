/** Día `AAAA-MM-DD` de Madrid de un instante. */
function diaMadrid(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

/** Lunes (AAAA-MM-DD) de la semana de Madrid que contiene `ahora`. */
export function lunesDeMadrid(ahora: Date): string {
  const [y, m, d] = diaMadrid(ahora).split("-").map(Number) as [number, number, number];
  const base = new Date(Date.UTC(y, m - 1, d));
  const retroceso = (base.getUTCDay() + 6) % 7; // lunes = 0
  base.setUTCDate(base.getUTCDate() - retroceso);
  return base.toISOString().slice(0, 10);
}

/** Primer día (AAAA-MM-01) del mes de Madrid que contiene `ahora`. */
export function primerDiaDeMesMadrid(ahora: Date): string {
  return `${diaMadrid(ahora).slice(0, 7)}-01`;
}

/** ¿Es lunes en Madrid? */
export function esLunesEnMadrid(ahora: Date): boolean {
  return lunesDeMadrid(ahora) === diaMadrid(ahora);
}

/** ¿Es día 1 del mes en Madrid? */
export function esPrimeroDeMesEnMadrid(ahora: Date): boolean {
  return diaMadrid(ahora).endsWith("-01");
}
