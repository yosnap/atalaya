import { GSC_CAMBIOS, type CambioBusqueda, type GrupoCambios, type GscCambio } from "../../shared/search-console-ui";
import { OTHERS_LABEL } from "../sources/search-console/queries";

/** Impresiones mínimas, en cada periodo, para que una consulta cuente (evita ruido de consultas casi sin datos). */
export const MINIMO_IMPRESIONES = 10;
/** Filas que se enseñan por grupo (el total real va en el contador). */
export const FILAS_POR_GRUPO = 50;
export const TOP_10 = 10;
export const CERCA_TOP_10_HASTA = 20;
/** Mejora o empeoramiento mínimo de posición, en puestos. */
export const SALTO_MINIMO = 1;

export interface ConsultaPeriodo {
  consulta: string;
  impresiones: number;
  posicion: number;
}

function mapa(filas: readonly ConsultaPeriodo[], minimo: number): Map<string, ConsultaPeriodo> {
  const resultado = new Map<string, ConsultaPeriodo>();
  for (const fila of filas) {
    if (fila.consulta === OTHERS_LABEL || fila.consulta === "" || fila.impresiones < minimo) continue;
    resultado.set(fila.consulta, fila);
  }
  return resultado;
}

/**
 * Clasifica las consultas entre dos periodos. Los grupos pueden solaparse (una consulta que entra al top 10 también
 * está mejorada). Solo cuentan consultas con al menos `minimo` impresiones en el periodo donde se evalúan.
 * - nuevas: con datos ahora y ninguna fila suficiente antes (se omiten con `sinNuevas`, cuando la lectura anterior estaba truncada).
 * - entraron/salieron del top 10: posición media ≤ 10 en un periodo y > 10 en el otro (con datos en ambos).
 * - mejoradas / empeoradas: cambio de al menos un puesto, con datos en ambos.
 * - cerca del top 10: posición actual entre 10,1 y 20.
 */
export function clasificarCambios(actual: readonly ConsultaPeriodo[], previo: readonly ConsultaPeriodo[], minimo = MINIMO_IMPRESIONES, opciones: { sinNuevas?: boolean } = {}): Record<GscCambio, GrupoCambios> {
  const ahora = mapa(actual, minimo);
  const antes = mapa(previo, minimo);
  const grupos = Object.fromEntries(GSC_CAMBIOS.map((c) => [c, [] as CambioBusqueda[]])) as Record<GscCambio, CambioBusqueda[]>;
  for (const [consulta, a] of ahora) {
    const p = antes.get(consulta);
    const fila: CambioBusqueda = { consulta, posicionActual: a.posicion, posicionAnterior: p?.posicion ?? null, impresiones: a.impresiones };
    // Con la lectura anterior truncada, la ausencia no prueba que la consulta sea nueva: no se clasifica.
    if (!p) {
      if (!opciones.sinNuevas) grupos.nuevas.push(fila);
    }
    else {
      if (a.posicion <= TOP_10 && p.posicion > TOP_10) grupos["entraron-top10"].push(fila);
      if (a.posicion > TOP_10 && p.posicion <= TOP_10) grupos["salieron-top10"].push(fila);
      if (p.posicion - a.posicion >= SALTO_MINIMO) grupos.mejoradas.push(fila);
      if (a.posicion - p.posicion >= SALTO_MINIMO) grupos.empeoradas.push(fila);
    }
    if (a.posicion > TOP_10 && a.posicion <= CERCA_TOP_10_HASTA) grupos["cerca-top10"].push(fila);
  }
  return Object.fromEntries(
    GSC_CAMBIOS.map((c) => {
      const ordenadas = grupos[c].sort((x, y) => y.impresiones - x.impresiones || x.consulta.localeCompare(y.consulta, "es"));
      return [c, { total: ordenadas.length, filas: ordenadas.slice(0, FILAS_POR_GRUPO) }];
    }),
  ) as Record<GscCambio, GrupoCambios>;
}
