import { SEO_BACKLINKS_TOP_LIMIT, SEO_COMPETITOR_RANK_LIMIT, SEO_RESEARCH_ITEMS_LIMIT, type SeoAuditMode, type SeoFeature } from "../../shared/seo";
import { DATAFORSEO_PRICES, estimateAuditUsd, estimateBacklinksUsd, estimateCompetitorUsd, estimateLabsCallUsd, estimateLlmTaskUsd, estimateRanksUsd, estimateResearchUsd, redondearUsd } from "./prices";

/** Tamaño del lote de enriquecimiento (el mismo que `ENRIQUECER_LOTE_MAX`; se repite para no importar el cliente del proveedor). */
export const ENRIQUECIMIENTO_LOTE = 100;
/** Mes de referencia para estimar y semanas por mes. */
export const DIAS_DE_REFERENCIA = 30;
export const SEMANAS_POR_MES = 52 / 12;

export interface ConfiguracionDeWeb {
  palabrasActivas: number;
  competidoresActivos: number;
  /** Preguntas de visibilidad en IA que se lanzarían cada semana: activas y confirmadas. */
  preguntasIaActivas: number;
  /** Familias de modelo elegidas para esas preguntas (como mucho 3). */
  modelosIa: number;
  auditMode: SeoAuditMode;
  auditMaxPages: number;
  auditJavascript: boolean;
}

export interface EstimacionFuncion {
  feature: SeoFeature;
  mensualUsd: number;
  porOperacionUsd: number | null;
  formula: string;
  detalle: string;
}

const numero = (v: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 4 }).format(v);
const usd = (v: number) => `${numero(v)} USD`;
const plural = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

/** Estimación de una función con la configuración actual de la web. Funciones puras: sin base de datos ni red. */
export function estimarFuncion(feature: SeoFeature, c: ConfiguracionDeWeb): EstimacionFuncion {
  switch (feature) {
    case "posiciones": {
      const porDia = estimateRanksUsd(1);
      return {
        feature,
        mensualUsd: redondearUsd(c.palabrasActivas * DIAS_DE_REFERENCIA * porDia),
        porOperacionUsd: null,
        formula: `${plural(c.palabrasActivas, "palabra", "palabras")} x ${DIAS_DE_REFERENCIA} días x ${usd(porDia)}`,
        detalle: "Una lectura diaria por palabra y dispositivo. Cada fila de seguimiento cuenta como una palabra.",
      };
    }
    case "auditoria": {
      const porAuditoria = estimateAuditUsd(c.auditMaxPages, c.auditJavascript);
      const mensual = c.auditMode === "mensual";
      return {
        feature,
        mensualUsd: mensual ? porAuditoria : 0,
        porOperacionUsd: porAuditoria,
        formula: mensual ? `1 auditoría al mes x ${usd(porAuditoria)}` : `A demanda: ${usd(porAuditoria)} por auditoría`,
        detalle: `Hasta ${plural(c.auditMaxPages, "página", "páginas")}${c.auditJavascript ? " con renderizado de JavaScript" : ""}. ${mensual ? "Se lanza una vez al mes." : "Solo se lanza al pedirla."}`,
      };
    }
    case "competidores": {
      const porLectura = estimateCompetitorUsd(SEO_COMPETITOR_RANK_LIMIT);
      return {
        feature,
        mensualUsd: redondearUsd(c.competidoresActivos * porLectura * SEMANAS_POR_MES),
        porOperacionUsd: null,
        formula: `${plural(c.competidoresActivos, "competidor", "competidores")} x ${usd(porLectura)} x ${numero(Math.round(SEMANAS_POR_MES * 100) / 100)} semanas`,
        detalle: `Una lectura semanal por competidor, hasta ${SEO_COMPETITOR_RANK_LIMIT} palabras.`,
      };
    }
    case "backlinks": {
      const lectura = estimateBacklinksUsd(SEO_BACKLINKS_TOP_LIMIT);
      return {
        feature,
        mensualUsd: lectura,
        porOperacionUsd: null,
        formula: `1 lectura al mes x ${usd(lectura)}`,
        detalle: `Resumen más los ${SEO_BACKLINKS_TOP_LIMIT} dominios que más enlazan. Precio: ${usd(DATAFORSEO_PRICES.backlinksTaskUsd)} por tarea y ${usd(DATAFORSEO_PRICES.backlinksRowUsd)} por fila.`,
      };
    }
    case "geo": {
      const porConsulta = estimateLlmTaskUsd();
      const consultas = c.preguntasIaActivas * c.modelosIa;
      return {
        feature,
        mensualUsd: redondearUsd(consultas * porConsulta * SEMANAS_POR_MES),
        porOperacionUsd: null,
        formula: `${plural(c.preguntasIaActivas, "pregunta", "preguntas")} x ${plural(c.modelosIa, "modelo", "modelos")} x ${usd(porConsulta)} x ${numero(Math.round(SEMANAS_POR_MES * 100) / 100)} semanas`,
        detalle: "Una consulta semanal por pregunta confirmada y modelo. El importe incluye el margen sobre el cobro por tarea; lo no consumido se devuelve.",
      };
    }
    case "investigacion": {
      const porBusqueda = estimateResearchUsd(SEO_RESEARCH_ITEMS_LIMIT);
      return { feature, mensualUsd: 0, porOperacionUsd: porBusqueda, formula: `A demanda: ${usd(porBusqueda)} por búsqueda`, detalle: "Solo se paga al investigar una palabra semilla desde el panel." };
    }
    case "enriquecimiento": {
      const porLote = estimateLabsCallUsd(ENRIQUECIMIENTO_LOTE);
      return { feature, mensualUsd: 0, porOperacionUsd: porLote, formula: `A demanda: ${usd(porLote)} por lote de hasta ${ENRIQUECIMIENTO_LOTE} consultas`, detalle: "Solo se paga al pulsar «Enriquecer» en Search Console." };
    }
  }
}

/** Estimación de las funciones, en el orden del catálogo. */
export function estimarTodas(c: ConfiguracionDeWeb, funciones: readonly SeoFeature[]): EstimacionFuncion[] {
  return funciones.map((f) => estimarFuncion(f, c));
}

/**
 * Lo que falta por gastar este mes con la configuración actual. Las lecturas diarias se prorratean por los días
 * que quedan; las semanales, por los lunes que quedan (incluido hoy); las mensuales solo cuentan si aún no se hicieron.
 * Las funciones a demanda no se prevén: solo cuestan cuando alguien las pide.
 */
export function pendienteDelMes(feature: SeoFeature, c: ConfiguracionDeWeb, entorno: { diasRestantes: number; lunesRestantes: number; yaGastadoEsteMes: boolean }): number {
  const e = estimarFuncion(feature, c);
  switch (feature) {
    case "posiciones":
      return redondearUsd(c.palabrasActivas * estimateRanksUsd(1) * entorno.diasRestantes);
    case "competidores":
      return redondearUsd(c.competidoresActivos * estimateCompetitorUsd(SEO_COMPETITOR_RANK_LIMIT) * entorno.lunesRestantes);
    case "geo":
      return redondearUsd(c.preguntasIaActivas * c.modelosIa * estimateLlmTaskUsd() * entorno.lunesRestantes);
    case "backlinks":
      return entorno.yaGastadoEsteMes ? 0 : e.mensualUsd;
    case "auditoria":
      return c.auditMode === "mensual" && !entorno.yaGastadoEsteMes ? e.mensualUsd : 0;
    default:
      return 0;
  }
}

/** Lunes que quedan en el mes de `hoy` (`AAAA-MM-DD`), contando hoy si lo es. */
export function lunesRestantesDelMes(hoy: string): number {
  const [y, m, d] = hoy.split("-").map(Number) as [number, number, number];
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let lunes = 0;
  for (let dia = d; dia <= ultimo; dia++) if (new Date(Date.UTC(y, m - 1, dia)).getUTCDay() === 1) lunes += 1;
  return lunes;
}
