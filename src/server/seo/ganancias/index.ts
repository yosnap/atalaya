import { GANANCIAS_VISTAS, UMBRALES, type FilaGanancia, type GananciaVista, type ResultadoVista } from "../../../shared/ganancias";
import type { FilaCruda } from "../gsc-agregacion";
import { indexar } from "./comun";
import { agruparCruce, canibalizacion, distanciaSorprendente, oportunidadesDeContenido, oportunidadesEnlacesInternos, type Cruce } from "./cruces";
import { fallosDeRastreo, indexarPaginas, redireccionesDesperdiciadas, trampasDeRastreo, type PaginaRastreo } from "./rastreo";
import { ascensos, caidas, ctrOportunidades, deterioro, nuevas, paginasQueCaen, perdidas, segundaPagina, visibilidadSinClics, type Indice } from "./vistas";

export interface LecturasGanancias {
  consultas: { actual: readonly FilaCruda[]; previo: readonly FilaCruda[]; actualTruncado: boolean; previoTruncado: boolean };
  paginas: { actual: readonly FilaCruda[]; previo: readonly FilaCruda[]; actualTruncado: boolean; previoTruncado: boolean };
  /** Lectura `query` + `page` del periodo actual; `null` si no se ha pedido (la vista activa no es de cruce). */
  cruce: { actual: readonly FilaCruda[]; truncado: boolean } | null;
  /** Enlaces internos entrantes por URL (clave de `claveUrl`) del último rastreo con detalle; `null`/ausente si la web no tiene ninguno. */
  enlaces?: { entrantes: ReadonlyMap<string, number>; incompleto?: boolean } | null;
  /** Páginas del último rastreo con detalle. `undefined`: no se ha pedido; `null`: la web no tiene rastreo con detalle. */
  rastreo?: { paginas: readonly PaginaRastreo[]; incompleto: boolean } | null;
}

type VistaSimple = Exclude<GananciaVista, VistaCruce | VistaRastreo>;
type VistaCruce = "riesgos-de-canibalizacion" | "paginas-distancia-sorprendente" | "oportunidades-de-contenido" | "oportunidades-enlaces-internos";
type VistaRastreo = "fallos-de-rastreo" | "trampas-de-rastreo" | "redirecciones-desperdiciadas";

const CLASIFICADORES: Record<VistaSimple, { dimension: "consultas" | "paginas"; clasificar: (a: Indice, p: Indice) => FilaGanancia[] }> = {
  "consultas-perdidas": { dimension: "consultas", clasificar: perdidas },
  "consultas-que-caen": { dimension: "consultas", clasificar: caidas },
  "paginas-que-caen": { dimension: "paginas", clasificar: paginasQueCaen },
  "ctr-oportunidades": { dimension: "consultas", clasificar: ctrOportunidades },
  "visibilidad-sin-clics": { dimension: "consultas", clasificar: visibilidadSinClics },
  "deterioro-del-contenido": { dimension: "paginas", clasificar: deterioro },
  "palabras-segunda-pagina": { dimension: "consultas", clasificar: segundaPagina },
  "nuevas-oportunidades": { dimension: "consultas", clasificar: nuevas },
  "consultas-crecientes": { dimension: "consultas", clasificar: ascensos },
  "paginas-en-ascenso": { dimension: "paginas", clasificar: ascensos },
};

/**
 * Clasifica todas las vistas con las lecturas de los dos periodos. Con una lectura truncada, la ausencia de una fila
 * no prueba nada: «Consultas perdidas» no se lista si la lectura actual vino truncada y «Nuevas oportunidades» si lo
 * fue la anterior. El resto de vistas se marcan `incompleto` si la lectura de su dimensión llegó truncada: sus
 * recuentos pueden quedarse cortos.
 */
export function calcularGanancias(l: LecturasGanancias): Record<GananciaVista, ResultadoVista> {
  const indices = {
    consultas: { actual: indexar(l.consultas.actual), previo: indexar(l.consultas.previo) },
    paginas: { actual: indexar(l.paginas.actual), previo: indexar(l.paginas.previo) },
  };
  const resultado = {} as Record<GananciaVista, ResultadoVista>;
  const lecturaCruce = l.cruce;
  const cruce: Cruce = agruparCruce(lecturaCruce?.actual ?? []);
  const sinCalcular: ResultadoVista = { total: 0, filas: [], fiable: false, incompleto: false, sinCalcular: true };
  const deCruce = (clasificar: () => FilaGanancia[], fiable: boolean): ResultadoVista => {
    if (!lecturaCruce) return sinCalcular;
    const todas = fiable ? clasificar() : [];
    return {
      total: todas.length,
      filas: todas.slice(0, UMBRALES.filasPorVista),
      fiable,
      incompleto: !fiable || lecturaCruce.truncado,
    };
  };
  const truncadoCruce = lecturaCruce?.truncado ?? false;
  // Con la lectura cruzada truncada faltan URLs: en canibalización cambiaría el reparto y en contenido podría faltar la URL bien posicionada. No se afirma nada.
  resultado["riesgos-de-canibalizacion"] = deCruce(() => canibalizacion(cruce), !truncadoCruce);
  resultado["paginas-distancia-sorprendente"] = deCruce(() => distanciaSorprendente(cruce), true);
  const fiableContenido = !truncadoCruce && !l.consultas.previoTruncado;
  resultado["oportunidades-de-contenido"] = deCruce(() => oportunidadesDeContenido(cruce, indices.consultas.previo), fiableContenido);
  // Con un rastreo truncado los entrantes son un mínimo (casi cualquier página pasaría el umbral): no se lista nada.
  let descartadas = 0;
  resultado["oportunidades-enlaces-internos"] = l.enlaces
    ? deCruce(() => {
        const r = oportunidadesEnlacesInternos(cruce, l.enlaces!.entrantes);
        descartadas = r.descartadas;
        return r.filas;
      }, !l.enlaces.incompleto)
    : lecturaCruce
      ? { total: 0, filas: [], fiable: false, incompleto: false, sinRastreo: true }
      : sinCalcular;
  // Con un rastreo truncado faltan páginas y enlaces: no se afirma nada y la vista queda como no fiable.
  const dePagina = (clasificar: (r: readonly PaginaRastreo[]) => FilaGanancia[], usaGsc = true): ResultadoVista => {
    const r = l.rastreo;
    if (r === undefined) return sinCalcular;
    if (r === null) return { total: 0, filas: [], fiable: false, incompleto: false, sinRastreo: true };
    if (r.incompleto) return { total: 0, filas: [], fiable: false, incompleto: true };
    const todas = clasificar(r.paginas);
    return { total: todas.length, filas: todas.slice(0, UMBRALES.filasPorVista), fiable: true, incompleto: usaGsc && l.paginas.actualTruncado };
  };
  const impresionesPorPagina = indexarPaginas(l.paginas.actual);
  resultado["fallos-de-rastreo"] = dePagina((r) => fallosDeRastreo(r, impresionesPorPagina));
  resultado["trampas-de-rastreo"] = dePagina((r) => trampasDeRastreo(r, impresionesPorPagina), false);
  resultado["redirecciones-desperdiciadas"] = dePagina((r) => redireccionesDesperdiciadas(r, impresionesPorPagina));
  for (const vista of GANANCIAS_VISTAS) {
    if (vista in resultado) continue;
    const { dimension, clasificar } = CLASIFICADORES[vista as VistaSimple];
    const lectura = l[dimension];
    const fiable = !(vista === "consultas-perdidas" && lectura.actualTruncado) && !(vista === "nuevas-oportunidades" && lectura.previoTruncado);
    const todas = fiable ? clasificar(indices[dimension].actual, indices[dimension].previo) : [];
    const incompleto = !fiable || lectura.actualTruncado || lectura.previoTruncado;
    resultado[vista] = { total: todas.length, filas: todas.slice(0, UMBRALES.filasPorVista), fiable, incompleto };
  }
  if (descartadas > 0) resultado["oportunidades-enlaces-internos"] = { ...resultado["oportunidades-enlaces-internos"], descartadas };
  return resultado;
}
