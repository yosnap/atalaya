import { ctrEsperado, type GscFiltro, type GscFiltroDimension, type MetricasGsc } from "../../shared/search-console-ui";

/** Fila cruda de Search Console con sus claves en el orden de las dimensiones pedidas. */
export interface FilaCruda {
  keys: string[];
  clicks: number;
  impressions: number;
  position: number;
}

/** Nombre de dimensión de la API para cada dimensión de filtro. */
export const DIMENSION_API: Record<GscFiltroDimension, string> = { consulta: "query", pagina: "page", pais: "country", dispositivo: "device" };

/** Dimensiones de la API que hay que pedir para poder filtrar (sin repetir, orden estable). */
export function dimensionesDeFiltros(filtros: readonly GscFiltro[]): string[] {
  return [...new Set(filtros.map((f) => DIMENSION_API[f.dimension]))].sort();
}

const normalizar = (texto: string) => texto.toLocaleLowerCase("es");

function cumple(valor: string, filtro: GscFiltro): boolean {
  const a = normalizar(valor);
  const b = normalizar(filtro.valor);
  if (filtro.operador === "igual") return a === b;
  if (filtro.operador === "contiene") return a.includes(b);
  return !a.includes(b);
}

/** Aplica los filtros sobre las claves de la fila; `dimensiones` es el orden de `keys`. */
export function aplicarFiltros(filas: readonly FilaCruda[], dimensiones: readonly string[], filtros: readonly GscFiltro[]): FilaCruda[] {
  if (filtros.length === 0) return [...filas];
  const posiciones = filtros.map((f) => dimensiones.indexOf(DIMENSION_API[f.dimension]));
  return filas.filter((fila) => filtros.every((f, i) => (posiciones[i]! >= 0 ? cumple(fila.keys[posiciones[i]!] ?? "", f) : true)));
}

interface Acumulado {
  clicks: number;
  impressions: number;
  posicionPonderada: number;
}

function nuevo(): Acumulado {
  return { clicks: 0, impressions: 0, posicionPonderada: 0 };
}

function sumar(acc: Acumulado, fila: FilaCruda) {
  acc.clicks += fila.clicks;
  acc.impressions += fila.impressions;
  acc.posicionPonderada += fila.position * fila.impressions;
}

export function metricas(acc: Acumulado): MetricasGsc {
  return {
    clics: acc.clicks,
    impresiones: acc.impressions,
    ctr: acc.impressions > 0 ? acc.clicks / acc.impressions : 0,
    posicion: acc.impressions > 0 ? acc.posicionPonderada / acc.impressions : 0,
  };
}

/** Totales de un conjunto de filas: suma de clics e impresiones y posición ponderada por impresiones. */
export function totalesDe(filas: readonly FilaCruda[]): MetricasGsc {
  const acc = nuevo();
  for (const fila of filas) sumar(acc, fila);
  return metricas(acc);
}

export interface FilaAgrupada extends MetricasGsc {
  clave: string;
  visibilidad: number;
}

/** Agrupa por la dimensión en `indice` (suma de las filas que comparten su valor). */
export function agruparPor(filas: readonly FilaCruda[], indice: number): FilaAgrupada[] {
  const mapa = new Map<string, Acumulado>();
  for (const fila of filas) {
    const clave = fila.keys[indice] ?? "";
    const acc = mapa.get(clave) ?? nuevo();
    sumar(acc, fila);
    mapa.set(clave, acc);
  }
  return [...mapa.entries()].map(([clave, acc]) => {
    const m = metricas(acc);
    return { clave, ...m, visibilidad: m.impresiones * ctrEsperado(m.posicion) };
  });
}

export type OrdenFila = "clics" | "impresiones" | "ctr" | "posicion" | "visibilidad" | "nombre";

/** Orden estable: desempata por clave. La posición ordena de mejor (menor) a peor; el resto, de mayor a menor. */
export function ordenarFilas<T extends FilaAgrupada>(filas: readonly T[], orden: OrdenFila): T[] {
  const valor = (f: T): number | string => (orden === "nombre" ? f.clave : f[orden]);
  return [...filas].sort((a, b) => {
    const va = valor(a);
    const vb = valor(b);
    const cmp =
      typeof va === "string" && typeof vb === "string"
        ? va.localeCompare(vb, "es")
        : orden === "posicion"
          ? (va as number) - (vb as number)
          : (vb as number) - (va as number);
    return cmp !== 0 ? cmp : a.clave.localeCompare(b.clave, "es");
  });
}

export interface PuntoAgregado extends MetricasGsc {
  fecha: string;
}

/**
 * Serie por fecha (índice de `date` en las claves). Con `tramo`, junta las fechas en tramos semanales con el
 * inicio de cada tramo como etiqueta; la posición sigue siendo la media ponderada por impresiones.
 */
export function serieDiaria(filas: readonly FilaCruda[], indiceFecha: number, tramo?: (fecha: string) => string): PuntoAgregado[] {
  const mapa = new Map<string, Acumulado>();
  for (const fila of filas) {
    const original = fila.keys[indiceFecha] ?? "";
    const fecha = tramo ? tramo(original) : original;
    const acc = mapa.get(fecha) ?? nuevo();
    sumar(acc, fila);
    mapa.set(fecha, acc);
  }
  return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, acc]) => ({ fecha, ...metricas(acc) }));
}
