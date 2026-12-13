import { UMBRALES as U, type FilaGanancia } from "../../../shared/ganancias";
import { ctrEsperado } from "../../../shared/search-console-ui";
import { fila, ordenar, type Elemento } from "./comun";

/** Lectura de un periodo ya indexada por clave. */
export type Indice = Map<string, Elemento>;

const MIN = U.impresionesMinimas;
/** Porcentaje entero de un umbral fraccionario, para comparar sin errores de coma flotante. */
const pc = (fraccion: number) => Math.round(fraccion * 100);
const suficiente = (e: Elemento | undefined): e is Elemento => e !== undefined && e.impresiones >= MIN;

/** Pares con datos suficientes en los dos periodos. */
function* enAmbos(actual: Indice, previo: Indice): Generator<[string, Elemento, Elemento]> {
  for (const [clave, a] of actual) {
    const p = previo.get(clave);
    if (suficiente(a) && suficiente(p)) yield [clave, a, p];
  }
}

/** Con impresiones previas suficientes y ahora por debajo del mínimo o ausente. */
export function perdidas(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, p] of previo) {
    if (p.impresiones < U.perdidas.impresionesPrevias) continue;
    const a = actual.get(clave);
    if (a && a.impresiones >= MIN) continue;
    salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => f.clicsAnterior ?? 0);
}

/** Caída de clics de al menos `caidaMinima` con clics previos suficientes. Sirve para consultas y páginas. */
export function caidas(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a, p] of enAmbos(actual, previo)) {
    if (p.clics < U.caidas.clicsPrevios) continue;
    if (a.clics * 100 <= p.clics * (100 - pc(U.caidas.caidaMinima))) salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => (f.clicsAnterior ?? 0) - f.clics);
}

/**
 * Páginas: igual que `caidas`, pero una página con clics previos suficientes que ahora falta o tiene menos de
 * `impresionesMinimas` impresiones cuenta como 0 clics y aparece (una página deindexada o redirigida es la caída más grave).
 */
export function paginasQueCaen(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, p] of previo) {
    if (!suficiente(p) || p.clics < U.caidas.clicsPrevios) continue;
    const a = actual.get(clave);
    if (suficiente(a) && a.clics * 100 > p.clics * (100 - pc(U.caidas.caidaMinima))) continue;
    salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => (f.clicsAnterior ?? 0) - f.clics);
}

/** Subida de clics de al menos `subidaMinima` y `clicsMinimosGanados` más. Sirve para consultas y páginas. */
export function ascensos(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a, p] of enAmbos(actual, previo)) {
    if (p.clics < U.ascensos.clicsPrevios) continue;
    if (a.clics * 100 >= p.clics * (100 + pc(U.ascensos.subidaMinima)) && a.clics - p.clics >= U.ascensos.clicsMinimosGanados) salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => f.clics - (f.clicsAnterior ?? 0));
}

/** Bien posicionadas con CTR muy por debajo del esperado de su posición. */
export function ctrOportunidades(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a] of actual) {
    if (a.impresiones < U.ctr.impresiones || !(a.posicion > 0) || a.posicion > U.ctr.posicionMaxima) continue;
    const esperado = ctrEsperado(a.posicion);
    const ctr = a.clics / a.impresiones;
    if (ctr >= esperado * U.ctr.fraccionDelEsperado) continue;
    salida.push(fila(a, previo.get(clave), clave, Math.max(0, Math.round(esperado * a.impresiones - a.clics))));
  }
  return ordenar(salida, (f) => f.potencial ?? 0);
}

/** Las impresiones suben y los clics no acompañan. */
export function visibilidadSinClics(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a, p] of enAmbos(actual, previo)) {
    if (p.impresiones < U.visibilidad.impresionesPrevias) continue;
    if (a.impresiones * 100 >= p.impresiones * (100 + pc(U.visibilidad.subidaImpresiones)) && a.clics * 100 <= p.clics * (100 + pc(U.visibilidad.subidaMaximaClics))) salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => f.impresiones - (f.impresionesAnterior ?? 0));
}

/** Páginas que pierden puestos y visibilidad a la vez. */
export function deterioro(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a, p] of enAmbos(actual, previo)) {
    if (p.impresiones < U.deterioro.impresionesPrevias || !(a.posicion > 0) || !(p.posicion > 0)) continue;
    if (a.posicion - p.posicion >= U.deterioro.puestosPerdidos && a.impresiones * 100 <= p.impresiones * (100 - pc(U.deterioro.caidaImpresiones))) salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => (f.impresionesAnterior ?? 0) - f.impresiones);
}

/** Posición media justo fuera del top 10. */
export function segundaPagina(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a] of actual) {
    if (a.impresiones < U.segundaPagina.impresiones) continue;
    if (a.posicion > U.segundaPagina.desde && a.posicion <= U.segundaPagina.hasta) salida.push(fila(a, previo.get(clave), clave));
  }
  return ordenar(salida, (f) => f.impresiones);
}

/** Sin presencia antes y con impresiones reales ahora. */
export function nuevas(actual: Indice, previo: Indice): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const [clave, a] of actual) {
    if (a.impresiones < U.nuevas.impresiones || !(a.posicion > 0) || a.posicion > U.nuevas.posicionMaxima) continue;
    const p = previo.get(clave);
    if (suficiente(p)) continue;
    salida.push(fila(a, p, clave));
  }
  return ordenar(salida, (f) => f.impresiones);
}
