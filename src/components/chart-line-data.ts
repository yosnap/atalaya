export interface PuntoSerie {
  /** Día `AAAA-MM-DD` en la base de día de la serie. */
  dia: string;
  valor: number | null;
}

export interface SerieLinea {
  id: string;
  nombre: string;
  /** Base de día de la fuente (p. ej. `Europe/Madrid`, `UTC`, `America/Los_Angeles`). */
  baseDia: string;
  puntos: PuntoSerie[];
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
