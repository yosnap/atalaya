import { z } from "zod";

/** Máximo de páginas y consultas por día; el resto se agrupa en `(otros)`. */
export const DEFAULT_TOP_N = 50;
export const OTHERS_LABEL = "(otros)";
/** Zona en la que Search Console cuenta los días. */
export const GSC_TIME_ZONE = "America/Los_Angeles";
/** Retraso fijo con el que Search Console suele tener cerrado un día. */
export const GSC_DELAY_DAYS = 3;

export const GSC_DIMENSIONS = [
  { key: "pagina", api: "page" },
  { key: "consulta", api: "query" },
] as const;

export interface GscQuery {
  startDate: string;
  endDate: string;
  dimensions?: string[];
  type: "web";
  dataState: "final";
  rowLimit: number;
}

/** Totales de la propiedad en el día, sin dimensiones. */
export function totalsQuery(day: string): GscQuery {
  return { startDate: day, endDate: day, type: "web", dataState: "final", rowLimit: 1 };
}

/** Las `topN` filas mayores por clics de una dimensión en el día (el orden por clics es el de la API). */
export function dimensionQuery(day: string, dimensionApi: string, topN: number): GscQuery {
  return { startDate: day, endDate: day, dimensions: [dimensionApi], type: "web", dataState: "final", rowLimit: topN };
}

/** Respuesta de `searchAnalytics.query`: sin datos, la API omite `rows`. */
export const queryResponseSchema = z.object({
  rows: z
    .array(z.object({ keys: z.array(z.string()).default([]), clicks: z.number(), impressions: z.number(), ctr: z.number().optional(), position: z.number().optional() }))
    .default([]),
});
export type GscResponse = z.infer<typeof queryResponseSchema>;
