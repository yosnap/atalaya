export interface PuntoSerie {
  /** Día `AAAA-MM-DD` en la base de día de la serie. */
  dia: string;
  valor: number | null;
  /** Día aún en curso en la base de día de la fuente: se dibuja en línea discontinua. */
  incompleto?: boolean;
}

export interface SerieLinea {
  id: string;
  nombre: string;
  /** Base de día de la fuente (p. ej. `Europe/Madrid`, `UTC`, `America/Los_Angeles`). */
  baseDia: string;
  puntos: PuntoSerie[];
  /** Color propio de la serie (por ejemplo una variable de serie); sin él manda el orden principal/comparación. */
  color?: string;
  /** La serie se mide en el eje derecho (otra escala). */
  eje?: "derecho";
  /** Eje derecho invertido: el valor menor va arriba (posición: 1 es mejor que 20). */
  invertir?: boolean;
}

export interface AnotacionLinea {
  dia: string;
  texto: string;
}

export interface FilaGrafica {
  dia: string;
  [serie: string]: number | string | null;
}

/** Une las series por día, ordenado, para la gráfica y para la tabla alternativa. */
export function unirSeries(series: SerieLinea[]): FilaGrafica[] {
  const filas = new Map<string, FilaGrafica>();
  for (const serie of series) {
    for (const punto of serie.puntos) {
      const fila = filas.get(punto.dia) ?? { dia: punto.dia };
      fila[serie.id] = punto.valor;
      filas.set(punto.dia, fila);
    }
  }
  return [...filas.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}

/** Una serie no mezcla bases de día distintas: todas las series de una gráfica comparten la misma. */
export function basesDeDia(series: SerieLinea[]): string[] {
  return [...new Set(series.map((s) => s.baseDia))];
}

export function diaCorto(dia: string): string {
  const [, mes, d] = dia.split("-");
  return `${d}/${mes}`;
}

export function diaLargo(dia: string): string {
  const [anio, mes, d] = dia.split("-");
  return `${d}/${mes}/${anio}`;
}

export function formatearValor(valor: number | null | undefined, unidad?: string): string {
  if (valor === null || valor === undefined) return "Sin dato";
  const texto = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 }).format(valor);
  return unidad ? `${texto} ${unidad}` : texto;
}

/** Día de hoy (`AAAA-MM-DD`) en la zona de la fuente; es el día que todavía no está completo. */
export function hoyEnZona(zona: string, ahora: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
  } catch {
    return ahora.toISOString().slice(0, 10);
  }
}

/** Marca como incompletos los puntos del día en curso o posteriores. */
export function marcarIncompletos(puntos: PuntoSerie[], hoy: string): PuntoSerie[] {
  return puntos.map((p) => (p.dia >= hoy ? { ...p, incompleto: true } : p));
}

/** Sufijo de la clave que lleva el tramo discontinuo de una serie. */
export const SUFIJO_PARCIAL = "~parcial";

/**
 * Une las series y separa cada una en tramo completo y tramo incompleto. El tramo incompleto arranca en el
 * último día completo para que la línea no se corte.
 */
export function unirSeriesConParciales(series: SerieLinea[]): FilaGrafica[] {
  const filas = unirSeries(series);
  const incompletos = new Map(series.map((s) => [s.id, new Set(s.puntos.filter((p) => p.incompleto).map((p) => p.dia))]));
  return filas.map((fila, i) => {
    const salida: FilaGrafica = { ...fila };
    for (const serie of series) {
      const marcados = incompletos.get(serie.id);
      if (!marcados || marcados.size === 0) continue;
      const valor = fila[serie.id] ?? null;
      const siguiente = filas[i + 1]?.dia;
      const esParcial = marcados.has(fila.dia);
      salida[serie.id] = esParcial ? null : valor;
      salida[`${serie.id}${SUFIJO_PARCIAL}`] = esParcial || (siguiente !== undefined && marcados.has(siguiente)) ? valor : null;
    }
    return salida;
  });
}
