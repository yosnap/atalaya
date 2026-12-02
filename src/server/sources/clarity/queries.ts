import { z } from "zod";

/** Clarity entrega la ventana en UTC. */
export const CLARITY_DAY_BASIS = "clarity:UTC";
export const CLARITY_URL = "https://www.clarity.ms/export-data/api/v1/project-live-insights";

/** Una petición por lectura: la ventana de 24 h desglosada por página y dispositivo (máximo documentado: tres dimensiones). */
export const CLARITY_QUERY = "numOfDays=1&dimension1=URL&dimension2=Device";

/** Peticiones diarias que permite Clarity por proyecto (documentación vigente: 10). */
export const CLARITY_DAILY_LIMIT = 10;
/** Intentos de lectura que Atalaya se permite por proyecto y día; el resto queda para verificar el token y lecturas manuales. */
export const CLARITY_ATTEMPT_BUDGET = 8;

/** Mayores filas por métrica que se guardan por día (la respuesta llega con hasta 1000 filas y sin paginar). */
export const CLARITY_TOP_ROWS = 100;

/** Métrica de Clarity, la de Atalaya y el campo de `information` del que sale su valor. `additive` indica si se puede sumar entre filas. */
export const CLARITY_METRICS = [
  { api: "Traffic", metric: "sesiones", field: "totalSessionCount", additive: true },
  { api: "DeadClickCount", metric: "clics_muertos", field: "subTotal", additive: true },
  { api: "RageClickCount", metric: "clics_rabia", field: "subTotal", additive: true },
  { api: "QuickbackClick", metric: "vueltas_atras_rapidas", field: "subTotal", additive: true },
  { api: "ScrollDepth", metric: "scroll_medio", field: "averageScrollDepth", additive: false },
] as const;

/** Los números llegan como texto o como número según la métrica. */
const numeroFlexible = z.union([z.number(), z.string()]).transform((v) => Number(v)).pipe(z.number().finite());

/** Respuesta: lista de métricas, cada una con filas cuyos campos varían con la métrica y las dimensiones. */
export const insightsSchema = z.array(
  z.object({
    metricName: z.string(),
    information: z.array(z.record(z.string(), z.unknown())).default([]),
  }),
);
export type ClarityInsights = z.infer<typeof insightsSchema>;

export const readNumber = (valor: unknown): number | undefined => {
  const r = numeroFlexible.safeParse(valor);
  return r.success ? r.data : undefined;
};

/** Valor de un campo buscando el nombre sin distinguir mayúsculas (la documentación no fija la capitalización de las dimensiones). */
export function readField(fila: Record<string, unknown>, nombre: string): unknown {
  const clave = Object.keys(fila).find((k) => k.toLowerCase() === nombre.toLowerCase());
  return clave === undefined ? undefined : fila[clave];
}
