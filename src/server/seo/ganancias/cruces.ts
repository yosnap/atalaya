import { UMBRALES as U, type FilaGanancia, type UrlGanancia } from "../../../shared/ganancias";
import { normalizarDestino } from "../crawler-normalize";
import { OTHERS_LABEL } from "../../sources/search-console/queries";
import type { FilaCruda } from "../gsc-agregacion";
import { fila, pc } from "./comun";
import type { Indice } from "./vistas";

/** Una URL de una consulta en la lectura cruzada. */
export interface Par {
  pagina: string;
  clics: number;
  impresiones: number;
  posicion: number;
}

/** Lectura cruzada agrupada por consulta. Se construye una vez y la usan todas las vistas de cruce. */
export type Cruce = Map<string, Par[]>;

/** Agrupa la lectura `query` + `page` por consulta. Se descartan las claves vacías y `(otros)`. */
export function agruparCruce(filas: readonly FilaCruda[]): Cruce {
  const grupos: Cruce = new Map();
  for (const f of filas) {
    const consulta = f.keys[0] ?? "";
    const pagina = f.keys[1] ?? "";
    if (consulta === "" || consulta === OTHERS_LABEL || pagina === "") continue;
    const par: Par = { pagina, clics: f.clicks, impresiones: f.impressions, posicion: f.position };
    const lista = grupos.get(consulta);
    if (lista) lista.push(par);
    else grupos.set(consulta, [par]);
  }
  return grupos;
}

const suma = (pares: readonly Par[], campo: "clics" | "impresiones") => pares.reduce((t, p) => t + p[campo], 0);
const porImpresiones = (a: Par, b: Par) => b.impresiones - a.impresiones || a.pagina.localeCompare(b.pagina);
/** La posición se compara tal como se muestra, con un decimal. */
const aUnDecimal = (p: number) => Math.round(p * 10) / 10;
const posicionOCero = (p: number) => (p > 0 ? p : null);

/** Orden estable: impresiones descendentes y, a igualdad, consulta y página. */
function ordenarPorImpresiones(filas: FilaGanancia[]): FilaGanancia[] {
  return filas.sort((a, b) => b.impresiones - a.impresiones || a.clave.localeCompare(b.clave, "es") || (a.pagina ?? "").localeCompare(b.pagina ?? ""));
}

function filaDe(consulta: string, pagina: string | null, pares: readonly Par[], posicion: number | null): FilaGanancia {
  const impresiones = suma(pares, "impresiones");
  const base = fila({ clave: consulta, clics: suma(pares, "clics"), impresiones, posicion: posicion ?? 0 }, undefined, consulta);
  return { ...base, pagina };
}

/** Varias URLs propias se reparten las impresiones de la misma consulta. */
export function canibalizacion(cruce: Cruce): FilaGanancia[] {
  const C = U.canibalizacion;
  const salida: FilaGanancia[] = [];
  for (const [consulta, pares] of cruce) {
    const total = suma(pares, "impresiones");
    if (total < C.impresiones) continue;
    const relevantes = pares.filter((p) => p.impresiones >= C.impresionesPorUrl).sort(porImpresiones);
    const segunda = relevantes[1];
    if (!segunda || segunda.impresiones * 100 < total * pc(C.cuotaSegunda)) continue;
    // Misma base que clics e impresiones de la fila: todas las URLs de la consulta con posición.
    const pesadas = pares.filter((p) => p.posicion > 0);
    const pesoTotal = suma(pesadas, "impresiones");
    const posicion = pesoTotal > 0 ? pesadas.reduce((t, p) => t + p.posicion * p.impresiones, 0) / pesoTotal : null;
    const urls: UrlGanancia[] = relevantes.slice(0, C.urlsMostradas).map((p) => ({ url: p.pagina, clics: p.clics, impresiones: p.impresiones, posicion: posicionOCero(p.posicion) }));
    salida.push({ ...filaDe(consulta, null, pares, posicion), urls, urlsTotal: relevantes.length });
  }
  return ordenarPorImpresiones(salida);
}

/** Pares consulta x página al final de la primera página o justo detrás. */
export function distanciaSorprendente(cruce: Cruce): FilaGanancia[] {
  const D = U.distancia;
  const salida: FilaGanancia[] = [];
  for (const [consulta, pares] of cruce) {
    for (const p of pares) {
      const posicion = aUnDecimal(p.posicion);
      if (p.impresiones < D.impresiones || !(posicion >= D.desde) || posicion > D.hasta) continue;
      salida.push(filaDe(consulta, p.pagina, [p], p.posicion));
    }
  }
  return ordenarPorImpresiones(salida);
}

/** Consultas nuevas con demanda y ninguna URL bien posicionada. */
export function oportunidadesDeContenido(cruce: Cruce, consultasPrevio: Indice): FilaGanancia[] {
  const K = U.contenido;
  const salida: FilaGanancia[] = [];
  for (const [consulta, pares] of cruce) {
    if (suma(pares, "impresiones") < K.impresiones) continue;
    const previo = consultasPrevio.get(consulta);
    if (previo && previo.impresiones >= U.impresionesMinimas) continue;
    const conPosicion = pares.filter((p) => p.posicion > 0);
    if (conPosicion.length === 0) continue;
    const mejor = conPosicion.reduce((m, p) => (p.posicion < m.posicion || (p.posicion === m.posicion && p.pagina < m.pagina) ? p : m));
    // La fila entera describe la mejor URL: página, clics, impresiones, CTR y posición salen del mismo par.
    if (aUnDecimal(mejor.posicion) <= K.posicionMinima) continue;
    salida.push(filaDe(consulta, mejor.pagina, [mejor], mejor.posicion));
  }
  return ordenarPorImpresiones(salida);
}

/** Clave común de una URL de Search Console y del rastreador: sin esquema ni `www.` y con la misma normalización. */
export function claveUrl(url: string): string | null {
  const destino = normalizarDestino(url);
  if (!destino || (destino.scheme !== "http" && destino.scheme !== "https")) return null;
  return destino.url.replace(/^https?:\/\/(www\.)?/, "");
}

/**
 * Páginas con demanda y posición mejorable que el último rastreo muestra con pocos enlaces internos entrantes.
 * `entrantes` es el inventario del rastreo (clave de URL de {@link claveUrl} → enlaces entrantes); una página que no
 * está en él no se lista porque no se sabe cuántos enlaces recibe. Una fila por página, con su consulta de más impresiones.
 */
export function oportunidadesEnlacesInternos(cruce: Cruce, entrantes: ReadonlyMap<string, number>): { filas: FilaGanancia[]; descartadas: number } {
  const E = U.enlacesInternos;
  const mejores = new Map<string, { consulta: string; par: Par; entrantes: number }>();
  const desconocidas = new Set<string>();
  for (const [consulta, pares] of cruce) {
    for (const p of pares) {
      const posicion = aUnDecimal(p.posicion);
      if (p.impresiones < E.impresiones || !(posicion >= E.posicionDesde) || posicion > E.posicionHasta) continue;
      const clave = claveUrl(p.pagina);
      const recibidos = clave === null ? undefined : entrantes.get(clave);
      if (clave === null || recibidos === undefined) {
        desconocidas.add(clave ?? p.pagina);
        continue;
      }
      if (recibidos > E.entrantesMaximos) continue;
      const actual = mejores.get(clave);
      if (!actual || p.impresiones > actual.par.impresiones || (p.impresiones === actual.par.impresiones && consulta.localeCompare(actual.consulta, "es") < 0)) mejores.set(clave, { consulta, par: p, entrantes: recibidos });
    }
  }
  const salida = [...mejores.values()].map((m) => ({ ...filaDe(m.consulta, m.par.pagina, [m.par], m.par.posicion), enlacesEntrantes: m.entrantes }));
  return { filas: ordenarPorImpresiones(salida), descartadas: desconocidas.size };
}
