import { GANANCIAS_VISTAS, UMBRALES, type FilaGanancia, type GananciaVista, type ResultadoVista } from "../../../shared/ganancias";
import type { FilaCruda } from "../gsc-agregacion";
import { indexar } from "./comun";
import { agruparCruce, canibalizacion, distanciaSorprendente, oportunidadesDeContenido, type Cruce } from "./cruces";
import { ascensos, caidas, ctrOportunidades, deterioro, nuevas, paginasQueCaen, perdidas, segundaPagina, visibilidadSinClics, type Indice } from "./vistas";

export interface LecturasGanancias {
  consultas: { actual: readonly FilaCruda[]; previo: readonly FilaCruda[]; actualTruncado: boolean; previoTruncado: boolean };
  paginas: { actual: readonly FilaCruda[]; previo: readonly FilaCruda[]; actualTruncado: boolean; previoTruncado: boolean };
  /** Lectura `query` + `page` del periodo actual. */
  cruce: { actual: readonly FilaCruda[]; truncado: boolean };
}

type VistaSimple = Exclude<GananciaVista, VistaCruce>;
type VistaCruce = "riesgos-de-canibalizacion" | "paginas-distancia-sorprendente" | "oportunidades-de-contenido";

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
  const cruce: Cruce = agruparCruce(l.cruce.actual);
  const deCruce = (lista: FilaGanancia[], fiable: boolean): ResultadoVista => ({
    total: fiable ? lista.length : 0,
    filas: fiable ? lista.slice(0, UMBRALES.filasPorVista) : [],
    fiable,
    incompleto: !fiable || l.cruce.truncado,
  });
  resultado["riesgos-de-canibalizacion"] = deCruce(canibalizacion(cruce), true);
  resultado["paginas-distancia-sorprendente"] = deCruce(distanciaSorprendente(cruce), true);
  // Con la lectura cruzada truncada puede faltar la URL bien posicionada de una consulta: no se afirma que no exista.
  const fiableContenido = !l.cruce.truncado && !l.consultas.previoTruncado;
  resultado["oportunidades-de-contenido"] = deCruce(fiableContenido ? oportunidadesDeContenido(cruce, indices.consultas.previo) : [], fiableContenido);
  for (const vista of GANANCIAS_VISTAS) {
    if (vista in resultado) continue;
    const { dimension, clasificar } = CLASIFICADORES[vista as VistaSimple];
    const lectura = l[dimension];
    const fiable = !(vista === "consultas-perdidas" && lectura.actualTruncado) && !(vista === "nuevas-oportunidades" && lectura.previoTruncado);
    const todas = fiable ? clasificar(indices[dimension].actual, indices[dimension].previo) : [];
    const incompleto = !fiable || lectura.actualTruncado || lectura.previoTruncado;
    resultado[vista] = { total: todas.length, filas: todas.slice(0, UMBRALES.filasPorVista), fiable, incompleto };
  }
  return resultado;
}
