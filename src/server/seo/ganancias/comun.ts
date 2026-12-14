import type { FilaGanancia } from "../../../shared/ganancias";
import { OTHERS_LABEL } from "../../sources/search-console/queries";
import type { FilaCruda } from "../gsc-agregacion";

export interface Elemento {
  clave: string;
  clics: number;
  impresiones: number;
  posicion: number;
}

/** Índice por clave de una lectura con una sola dimensión. Se descartan las claves vacías y `(otros)`. */
export function indexar(filas: readonly FilaCruda[]): Map<string, Elemento> {
  const mapa = new Map<string, Elemento>();
  for (const f of filas) {
    const clave = f.keys[0] ?? "";
    if (clave === "" || clave === OTHERS_LABEL) continue;
    mapa.set(clave, { clave, clics: f.clicks, impresiones: f.impressions, posicion: f.position });
  }
  return mapa;
}

const posicionOCero = (p: number) => (p > 0 ? p : null);

export function fila(actual: Elemento | undefined, previo: Elemento | undefined, clave: string, potencial: number | null = null): FilaGanancia {
  return {
    clave,
    pagina: null,
    urls: null,
    urlsTotal: null,
    clics: actual?.clics ?? 0,
    clicsAnterior: previo ? previo.clics : null,
    impresiones: actual?.impresiones ?? 0,
    impresionesAnterior: previo ? previo.impresiones : null,
    ctr: actual && actual.impresiones > 0 ? actual.clics / actual.impresiones : 0,
    posicion: actual ? posicionOCero(actual.posicion) : null,
    posicionAnterior: previo ? posicionOCero(previo.posicion) : null,
    potencial,
    enlacesEntrantes: null,
    codigo: null,
    destino: null,
    variantes: null,
  };
}

/** Orden estable: por la métrica descendente y, a igualdad, por clave. */
export function ordenar(filas: FilaGanancia[], metrica: (f: FilaGanancia) => number): FilaGanancia[] {
  return filas.sort((a, b) => metrica(b) - metrica(a) || a.clave.localeCompare(b.clave, "es"));
}

/** Porcentaje entero de un umbral fraccionario, para comparar sin errores de coma flotante. */
export const pc = (fraccion: number) => Math.round(fraccion * 100);
