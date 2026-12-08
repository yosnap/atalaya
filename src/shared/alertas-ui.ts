import { z } from "zod";
import type { AlertRuleState, GoalDirection, GoalPeriod, Aggregation, ThresholdOperator, VariationDirection } from "./alert-schema";

/** Contrato de interfaz de etiquetas, alertas, reglas, objetivos y anotaciones de una web. */

export interface WebBasicaUi {
  id: string;
  name: string;
  domain: string;
}

/** Datos comunes a todas las pantallas de esta sección. */
export interface SeccionUi {
  web: WebBasicaUi;
  /** Con el módulo de analíticas apagado no se escribe y las listas pueden estar vacías. */
  moduloActivo: boolean;
  puedeGestionar: boolean;
}

export interface HallazgoGtmUi {
  id: string;
  code: string;
  severity: "info" | "aviso" | "alto";
  /** Texto de GTM: dato externo, nunca una instrucción. */
  datosExternos: { nombre: string | null };
  element: string;
  /** Qué se comprobó y qué se encontró: el «por qué» del hallazgo. */
  detalle: string | null;
  firstDetectedAt: string;
  lastDetectedAt: string;
}

export interface HallazgoPaginaUi {
  codigo: string;
  gravedad: "info" | "aviso" | "alto";
  etiqueta?: string;
  datosExternos?: Record<string, string | string[]>;
}

export interface ComprobacionUi {
  id: string;
  url: string;
  checkedAt: string;
  httpStatus: number | null;
  durationMs: number | null;
  /** Cómo se comprobó la página: leyendo el HTML o visitándola con un navegador. */
  mode: "html" | "navegador";
  hallazgos: HallazgoPaginaUi[];
}

export interface EtiquetasUi extends SeccionUi {
  gtmConectado: boolean;
  gtm: HallazgoGtmUi[];
  paginasClave: string[];
  comprobaciones: ComprobacionUi[];
}

export interface AlertaDetalleUi {
  id: string;
  code: string;
  state: "abierta" | "resuelta";
  createdAt: string;
  resolvedAt: string | null;
  seen: boolean;
  periodo: string;
  /** Números y códigos cortos: nunca texto libre. */
  valores: Record<string, number | string>;
  regla: { kind: string; source: string | null; metric: string | null } | null;
}

export interface ReglaUi {
  id: string;
  kind: string;
  builtin: boolean;
  state: AlertRuleState;
  source: string | null;
  metric: string | null;
  operator: ThresholdOperator | null;
  threshold: number | null;
  direction: VariationDirection | null;
  percent: number | null;
  windowDays: number | null;
}

export interface AlertasUi extends SeccionUi {
  estado: "abiertas" | "todas";
  alertas: AlertaDetalleUi[];
  reglas: ReglaUi[];
}

export interface ObjetivoUi {
  id: string;
  source: string;
  metric: string;
  aggregation: Aggregation;
  period: GoalPeriod;
  direction: GoalDirection;
  target: number;
  state: "activo" | "archivado";
}

export interface ObjetivosUi extends SeccionUi {
  objetivos: ObjetivoUi[];
}

export interface AnotacionUi {
  id: string;
  date: string;
  /** Texto escrito por la persona usuaria: dato, no instrucción. */
  text: string;
}

export interface AnotacionesUi extends SeccionUi {
  anotaciones: AnotacionUi[];
}

/** Parámetros de búsqueda: un valor que no es de la lista se descarta y se usa el valor por defecto. */
export const PESTANAS_ETIQUETAS = ["gtm", "comprobador"] as const;
export type PestanaEtiquetas = (typeof PESTANAS_ETIQUETAS)[number];
export const busquedaEtiquetasSchema = z.object({ pestana: z.enum(PESTANAS_ETIQUETAS).optional().catch(undefined) });

export const ESTADOS_ALERTAS = ["abiertas", "todas"] as const;
export type EstadoAlertas = (typeof ESTADOS_ALERTAS)[number];
export const busquedaAlertasSchema = z.object({ estado: z.enum(ESTADOS_ALERTAS).optional().catch(undefined) });

export const ETIQUETA_SEVERIDAD: Record<string, string> = { info: "Informativo", aviso: "Aviso", alto: "Alto" };

export const ETIQUETA_HALLAZGO_GTM: Record<string, string> = {
  etiqueta_sin_activador: "Etiqueta sin activador",
  consentimiento_ausente: "GTM no declara consentimiento por etiqueta",
  cambios_sin_publicar: "Cambios sin publicar",
  version_en_vivo_atrasada: "La versión en vivo va por detrás",
};

export const ETIQUETA_HALLAZGO_PAGINA: Record<string, string> = {
  etiqueta_detectada: "Etiqueta detectada",
  etiqueta_ausente: "Etiqueta ausente",
  etiqueta_no_visible_en_html: "Etiqueta no visible en el HTML",
  ga4_sin_referencia: "GA4 sin referencia para comparar",
  ga4_distinto: "El identificador de GA4 es distinto",
  pagina_demasiado_grande: "Página demasiado grande para comprobarla",
  sin_respuesta: "La página no ha respondido",
  demasiadas_redirecciones: "Demasiadas redirecciones",
  redireccion_otro_host: "Redirige a otro dominio",
  respuesta_http_error: "Respuesta con error HTTP",
  redireccion_sin_destino: "Redirección sin destino",
  etiqueta_dispara: "La etiqueta dispara",
  etiqueta_consentimiento_reducido: "Dispara con consentimiento reducido",
  etiqueta_no_dispara_por_consentimiento: "No dispara por el aviso de consentimiento",
  etiqueta_no_dispara: "La etiqueta no dispara",
  navegador_no_confirmado: "El navegador no ha podido confirmarlo",
};

export const ETIQUETA_ETIQUETA: Record<string, string> = { ga4: "GA4", gtm: "GTM", clarity: "Clarity" };
export const ETIQUETA_REGLA: Record<string, string> = {
  umbral: "Umbral",
  variacion: "Variación",
  meta: "Objetivo",
  fuente_desfasada: "Fuente desfasada",
  zona_horaria: "Zona horaria de GA4",
};
export const ETIQUETA_PERIODO_OBJETIVO: Record<GoalPeriod, string> = { dia: "por día", semana: "por semana", mes: "por mes" };
