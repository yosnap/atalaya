import { z } from "zod";
import { FRAGMENTOS_BOT } from "../../../shared/bots-ia";

/** Cloudflare cuenta los días en UTC. */
export const CF_DAY_BASIS = "cf:UTC";

/** Métrica de Atalaya y campo de `sum` de `httpRequests1dGroups` del que sale. */
export const CF_SUM_METRICS = [
  { metric: "peticiones", api: "requests" },
  { metric: "ancho_banda", api: "bytes" },
  { metric: "peticiones_cacheadas", api: "cachedRequests" },
  { metric: "ancho_banda_cacheado", api: "cachedBytes" },
  { metric: "amenazas", api: "threats" },
  { metric: "paginas_vistas", api: "pageViews" },
] as const;

/** Métricas que salen de otros campos: visitantes únicos del día y peticiones 4xx y 5xx. */
export const CF_DERIVED_METRICS = ["visitantes_unicos", "peticiones_4xx", "peticiones_5xx"] as const;

const QUERY = `query ZonaDia($zoneTag: string, $desde: Date, $hasta: Date) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequests1dGroups(limit: 10, filter: { date_geq: $desde, date_lt: $hasta }) {
        dimensions { date }
        sum {
          requests
          bytes
          cachedRequests
          cachedBytes
          threats
          pageViews
          responseStatusMap { edgeResponseStatus requests }
        }
        uniq { uniques }
      }
    }
  }
}`;

export interface CloudflareGraphqlBody {
  query: string;
  variables: { zoneTag: string; desde: string; hasta: string };
}

/** Consulta diaria de una zona: el día `day` (inclusive) hasta el siguiente (exclusive). */
export function dailyQuery(zoneTag: string, day: string): CloudflareGraphqlBody {
  const siguiente = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { query: QUERY, variables: { zoneTag, desde: day, hasta: siguiente } };
}

const numero = z.number().default(0);

const grupo = z.object({
  dimensions: z.object({ date: z.string() }),
  sum: z
    .object({
      requests: numero,
      bytes: numero,
      cachedRequests: numero,
      cachedBytes: numero,
      threats: numero,
      pageViews: numero,
      responseStatusMap: z.array(z.object({ edgeResponseStatus: z.number(), requests: numero })).default([]),
    })
    .default({ requests: 0, bytes: 0, cachedRequests: 0, cachedBytes: 0, threats: 0, pageViews: 0, responseStatusMap: [] }),
  uniq: z.object({ uniques: numero }).default({ uniques: 0 }),
});

/** Respuesta de GraphQL: los errores llegan con estado 200 en `errors`. */
export const graphqlSchema = z.object({
  data: z
    .object({ viewer: z.object({ zones: z.array(z.object({ httpRequests1dGroups: z.array(grupo).default([]) })) }) })
    .nullish(),
  errors: z.array(z.object({ message: z.string().max(2000).default(""), extensions: z.object({ code: z.string().optional() }).partial().optional() })).nullish(),
});
export type CloudflareGraphql = z.infer<typeof graphqlSchema>;
export type CloudflareGroup = z.infer<typeof grupo>;

/** Envoltorio de las respuestas REST de Cloudflare. */
export const verifySchema = z.object({ success: z.boolean(), result: z.object({ status: z.string().max(40) }).nullish() });
export const zonesSchema = z.object({
  success: z.boolean(),
  result: z
    .array(z.object({ id: z.string().regex(/^[a-f0-9]{32}$/), name: z.string().max(253), status: z.string().max(40).default(""), account: z.object({ name: z.string().max(200).default("") }).partial().optional() }))
    .default([]),
  result_info: z.object({ total_pages: z.number().int().min(0).default(1) }).partial().optional(),
});

/** Máximo de filas por consulta de la API de Cloudflare para este conjunto de datos. */
export const CF_BOT_LIMITE = 10_000;

/**
 * `userAgent_like` podría distinguir mayúsculas (sin verificar contra una zona real): se piden el fragmento tal cual y
 * en minúsculas, y la familia se decide luego en el código, sin distinguirlas.
 */
const VARIANTES = [...new Set(FRAGMENTOS_BOT.flatMap((f) => [f, f.toLowerCase()]))];
const FILTRO_AGENTES = VARIANTES.map((f) => `{ userAgent_like: "%${f}%" }`).join(", ");

/**
 * Peticiones del día agrupadas por agente de usuario, solo las que se identifican como bot. Los fragmentos son
 * constantes del código (nunca entrada de usuario). `requestSource: "eyeball"` deja fuera el tráfico interno.
 */
const QUERY_BOTS = `query ZonaBots($zoneTag: string, $desde: Time, $hasta: Time) {
  viewer {
    zones(filter: { zoneTag: $zoneTag }) {
      httpRequestsAdaptiveGroups(
        limit: ${CF_BOT_LIMITE}
        orderBy: [count_DESC]
        filter: { datetime_geq: $desde, datetime_lt: $hasta, requestSource: "eyeball", OR: [${FILTRO_AGENTES}] }
      ) {
        count
        dimensions { userAgent }
      }
    }
  }
}`;

/** Consulta de bots del día `day` UTC (inclusive) al siguiente (exclusive). */
export function botsQuery(zoneTag: string, day: string): CloudflareGraphqlBody {
  const siguiente = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { query: QUERY_BOTS, variables: { zoneTag, desde: `${day}T00:00:00Z`, hasta: `${siguiente}T00:00:00Z` } };
}

export const botsGraphqlSchema = z.object({
  data: z
    .object({
      viewer: z.object({
        zones: z.array(
          z.object({
            httpRequestsAdaptiveGroups: z.array(z.object({ count: z.number().default(0), dimensions: z.object({ userAgent: z.string().max(2000).default("") }) })).default([]),
          }),
        ),
      }),
    })
    .nullish(),
  errors: graphqlSchema.shape.errors,
});
export type CloudflareBotsGraphql = z.infer<typeof botsGraphqlSchema>;
