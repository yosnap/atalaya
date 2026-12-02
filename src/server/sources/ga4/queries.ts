import { z } from "zod";

/** Máximo de valores por dimensión y día; el resto se agrupa en `(otros)`. */
export const DEFAULT_TOP_N = 50;
export const OTHERS_LABEL = "(otros)";

/** Métrica de Atalaya, nombre de la API de GA4 y si se puede sumar entre filas de una dimensión. */
export const GA4_METRICS = [
  { metric: "sesiones", api: "sessions", additive: true },
  { metric: "usuarios", api: "totalUsers", additive: false },
  { metric: "eventos_clave", api: "keyEvents", additive: true },
  { metric: "ingresos", api: "totalRevenue", additive: true },
] as const;

export const GA4_DIMENSIONS = [
  { key: "fuente_medio", api: "sessionSourceMedium" },
  { key: "pagina_entrada", api: "landingPagePlusQueryString" },
  { key: "dispositivo", api: "deviceCategory" },
  { key: "pais", api: "country" },
] as const;

/** Dimensión con las páginas de entrada del tráfico orgánico, para cruzarlas con las páginas de Search Console. */
export const ORGANIC_LANDING_DIMENSION = "pagina_entrada_organica";
/** Canal de GA4 que cuenta como búsqueda orgánica. */
export const ORGANIC_CHANNEL = "Organic Search";
/** Métricas del cruce con SEO: lo que cada página de entrada orgánica produce. */
export const ORGANIC_LANDING_METRICS = [
  { metric: "sesiones", api: "sessions" },
  { metric: "eventos_clave", api: "keyEvents" },
  { metric: "ingresos", api: "totalRevenue" },
] as const;

/** Dimensión con el tráfico por fuente, medio y campaña de GA4, para cruzarlo con las campañas de anuncios. */
export const CAMPAIGN_TRAFFIC_DIMENSION = "campana_ga4";
export const CAMPAIGN_TRAFFIC_SEPARATOR = "|";
/** Métricas del cruce con campañas: sesiones, conversiones (eventos clave) e ingresos. */
export const CAMPAIGN_TRAFFIC_METRICS = ORGANIC_LANDING_METRICS;

export interface Ga4Query {
  dateRanges: { startDate: string; endDate: string }[];
  dimensions?: { name: string }[];
  dimensionFilter?: { filter: { fieldName: string; stringFilter: { matchType: "EXACT"; value: string } } };
  metrics: { name: string }[];
  orderBys?: { metric: { metricName: string }; desc: boolean }[];
  limit?: string;
}

const metricas = GA4_METRICS.map((m) => ({ name: m.api }));

/** Totales del día, sin dimensiones. */
export function totalsQuery(day: string): Ga4Query {
  return { dateRanges: [{ startDate: day, endDate: day }], metrics: metricas };
}

/** Las `topN` filas mayores por sesiones de una dimensión en el día. */
export function dimensionQuery(day: string, dimensionApi: string, topN: number): Ga4Query {
  return {
    dateRanges: [{ startDate: day, endDate: day }],
    dimensions: [{ name: dimensionApi }],
    metrics: metricas,
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    limit: String(topN),
  };
}

/** Las `topN` páginas de entrada con más sesiones del canal orgánico en el día. */
export function organicLandingQuery(day: string, topN: number): Ga4Query {
  return {
    dateRanges: [{ startDate: day, endDate: day }],
    dimensions: [{ name: "landingPagePlusQueryString" }],
    dimensionFilter: { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value: ORGANIC_CHANNEL } } },
    metrics: ORGANIC_LANDING_METRICS.map((m) => ({ name: m.api })),
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    limit: String(topN),
  };
}

/** Las `topN` combinaciones de fuente, medio y campaña con más sesiones en el día. */
export function campaignTrafficQuery(day: string, topN: number): Ga4Query {
  return {
    dateRanges: [{ startDate: day, endDate: day }],
    dimensions: [{ name: "sessionSource" }, { name: "sessionMedium" }, { name: "sessionCampaignName" }],
    metrics: CAMPAIGN_TRAFFIC_METRICS.map((m) => ({ name: m.api })),
    orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
    limit: String(topN),
  };
}

/** Respuesta de `runReport`: los valores de métrica llegan como texto. */
export const reportSchema = z.object({
  rows: z
    .array(z.object({ dimensionValues: z.array(z.object({ value: z.string() })).default([]), metricValues: z.array(z.object({ value: z.string() })) }))
    .default([]),
  rowCount: z.number().optional(),
  metadata: z.object({ timeZone: z.string().optional(), currencyCode: z.string().optional(), dataLossFromOtherRow: z.boolean().optional() }).default({}),
});
export type Ga4Report = z.infer<typeof reportSchema>;
