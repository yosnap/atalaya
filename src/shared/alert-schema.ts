import { z } from "zod";
import { AD_PLATFORMS } from "./campaigns";
import { CONNECTION_SOURCES } from "./connection-sources";
import { isoDay } from "./sync-schema";

/**
 * Objetivos, reglas de alerta, eventos y anotaciones. Un mismo esquema valida la entrada del repositorio, y
 * lo usarán la API REST y las herramientas MCP. Las alertas no llevan texto libre: llevan códigos y valores.
 */

export const ALERT_RULE_KINDS = ["umbral", "variacion", "meta", "fuente_desfasada", "zona_horaria", "token_por_caducar"] as const;
export type AlertRuleKind = (typeof ALERT_RULE_KINDS)[number];
/** Tipos que crea la persona usuaria; los demás son reglas incorporadas o nacen de un objetivo. */
export const USER_RULE_KINDS = ["umbral", "variacion"] as const;

export const ALERT_RULE_STATES = ["activa", "pausada", "archivada"] as const;
export type AlertRuleState = (typeof ALERT_RULE_STATES)[number];

export const ALERT_EVENT_STATES = ["abierta", "resuelta"] as const;
export type AlertEventState = (typeof ALERT_EVENT_STATES)[number];

export const GOAL_STATES = ["activo", "archivado"] as const;
export const GOAL_PERIODS = ["dia", "semana", "mes"] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];
export const GOAL_DIRECTIONS = ["minimo", "maximo"] as const;
export type GoalDirection = (typeof GOAL_DIRECTIONS)[number];
export const AGGREGATIONS = ["suma", "media"] as const;
export type Aggregation = (typeof AGGREGATIONS)[number];

export const THRESHOLD_OPERATORS = ["mayor", "menor"] as const;
export type ThresholdOperator = (typeof THRESHOLD_OPERATORS)[number];
export const VARIATION_DIRECTIONS = ["sube", "baja"] as const;
export type VariationDirection = (typeof VARIATION_DIRECTIONS)[number];
export const VARIATION_WINDOWS = [7, 28] as const;
export type VariationWindow = (typeof VARIATION_WINDOWS)[number];

export const ANNOTATION_KINDS = ["manual"] as const;
export const ANNOTATION_STATES = ["activa", "archivada"] as const;
export const MAX_ANNOTATION_LENGTH = 500;

/** Códigos de los eventos de alerta: el servidor nunca compone frases con texto externo. */
export const ALERT_CODES = ["umbral_superado", "umbral_no_alcanzado", "variacion_sube", "variacion_baja", "objetivo_no_cumplido", "fuente_desfasada", "zona_horaria_cambiada", "token_por_caducar"] as const;
export type AlertCode = (typeof ALERT_CODES)[number];

/** Reglas incorporadas que se crean con cada web: fuente desfasada por fuente de métricas y cambio de zona horaria de GA4. */
export const BUILTIN_RULES = [
  ...["ga4", "search_console", "cloudflare", "clarity"].map((source) => ({ kind: "fuente_desfasada" as const, source })),
  { kind: "zona_horaria" as const, source: "ga4" },
] as const;

/** Regla incorporada por plataforma de anuncios: se crea al ligar la cuenta a la web. */
export const TOKEN_RULE_KIND = "token_por_caducar" as const;

/** Las reglas de métricas solo leen fuentes de métricas (las tareas no escriben `metric_daily`). */
export const ALERT_SOURCES = CONNECTION_SOURCES.filter((fuente) => fuente !== "gtm");
export const alertSourceSchema = z.enum(ALERT_SOURCES as unknown as [string, ...string[]], { error: `La fuente debe ser una de: ${ALERT_SOURCES.join(", ")}` });

export const metricNameSchema = z.string().trim().regex(/^[a-z][a-z0-9_]{1,63}$/, "La métrica debe estar en minúsculas, con números y guiones bajos.");

const numeroFinito = z.number({ error: "Debe ser un número" }).finite("Debe ser un número finito").refine((n) => Math.abs(n) < 1e15, "El valor es demasiado grande");

/** Métricas derivadas por campaña que admite una regla de umbral con `campaignId`. */
export const CAMPAIGN_RULE_METRICS = ["gasto", "cpa"] as const;
/** Días de antelación con los que avisa la regla incorporada `token_por_caducar`. */
export const TOKEN_EXPIRY_WARNING_DAYS = 7;
const esPlataforma = (fuente: string) => (AD_PLATFORMS as readonly string[]).includes(fuente);

export const umbralInputSchema = z
  .strictObject({
    kind: z.literal("umbral"),
    siteId: z.uuid(),
    source: alertSourceSchema,
    metric: metricNameSchema,
    operator: z.enum(THRESHOLD_OPERATORS),
    threshold: numeroFinito,
    /** Campaña a la que se limita la regla (`ad_campaign.id`); solo con una plataforma de anuncios. */
    campaignId: z.uuid().optional(),
  })
  .refine((r) => r.campaignId === undefined || (esPlataforma(r.source) && (CAMPAIGN_RULE_METRICS as readonly string[]).includes(r.metric)), {
    message: `Una regla por campaña usa una plataforma de anuncios y la métrica ${CAMPAIGN_RULE_METRICS.join(" o ")}.`,
    path: ["campaignId"],
  });

export const variacionInputSchema = z.strictObject({
  kind: z.literal("variacion"),
  siteId: z.uuid(),
  source: alertSourceSchema,
  metric: metricNameSchema,
  direction: z.enum(VARIATION_DIRECTIONS),
  /** Porcentaje de cambio respecto a la media de los días de comparación; entre 1 y 1000. */
  percent: z.number().finite().min(1, "El porcentaje mínimo es 1").max(1000, "El porcentaje máximo es 1000"),
  windowDays: z.union([z.literal(7), z.literal(28)], { error: "La comparación es con 7 o 28 días" }),
});

export const alertRuleInputSchema = z.discriminatedUnion("kind", [umbralInputSchema, variacionInputSchema]);
export type AlertRuleInput = z.infer<typeof alertRuleInputSchema>;

export const goalInputSchema = z.strictObject({
  siteId: z.uuid(),
  source: alertSourceSchema,
  metric: metricNameSchema,
  aggregation: z.enum(AGGREGATIONS),
  period: z.enum(GOAL_PERIODS),
  direction: z.enum(GOAL_DIRECTIONS),
  target: numeroFinito.refine((n) => n >= 0, "El objetivo no puede ser negativo"),
});
export type GoalInput = z.infer<typeof goalInputSchema>;

const sinSaltos = (valor: string) => !/[\r\n]/.test(valor) && !valor.includes(String.fromCharCode(0));
/** Texto de una anotación: dato escrito por la persona usuaria; sale solo bajo `datosExternos`. */
export const annotationTextSchema = z.string().trim().min(1, "La anotación no puede estar vacía").max(MAX_ANNOTATION_LENGTH, `La anotación no puede pasar de ${MAX_ANNOTATION_LENGTH} caracteres`).refine(sinSaltos, "La anotación no puede llevar saltos de línea");

export const annotationInputSchema = z.strictObject({
  siteId: z.uuid(),
  /** Día en UTC, `AAAA-MM-DD`. */
  date: isoDay,
  text: annotationTextSchema,
});
export type AnnotationInput = z.infer<typeof annotationInputSchema>;

/** Valores que acompañan a un evento: números y códigos cortos, nunca texto libre.
 *  Admite `/` porque los códigos de zona horaria IANA (`Europe/Madrid`) lo llevan. */
const CODIGO_VALOR = /^[a-z0-9_:.\/-]{1,64}$/i;
export const alertValuesSchema = z.record(z.string().regex(/^[a-z][a-zA-Z0-9]{0,31}$/), z.union([z.number().finite(), z.string().regex(CODIGO_VALOR)])).refine((v) => Object.keys(v).length <= 12, "Demasiados valores");
export type AlertValues = z.infer<typeof alertValuesSchema>;

/** Resultado de evaluar una regla: lo que la evaluación decide, sin tocar la base de datos. */
export type RuleOutcome =
  | { status: "cumple" | "no_cumple"; period: string; code: AlertCode; values: AlertValues }
  | { status: "sin_datos" | "modulo_apagado" | "sin_conexion"; reason: string };
