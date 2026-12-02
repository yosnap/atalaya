import { z } from "zod";
import { dayInZone } from "../../../shared/sync-schema";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { callGscForSeo, findGscProperty, type GscSeoDeps } from "./seo-client";

export const SITEMAPS_SOURCE = "gsc_sitemaps";
const MAX_SITEMAPS = 50;

const cantidad = z.union([z.string(), z.number()]).transform((v) => Number(v)).pipe(z.number().finite().nonnegative());

const respuestaSchema = z.object({
  sitemap: z
    .array(
      z.object({
        path: z.string().max(2000),
        errors: cantidad.optional(),
        warnings: cantidad.optional(),
        contents: z.array(z.object({ type: z.string().optional(), submitted: cantidad.optional(), indexed: cantidad.optional() })).optional(),
      }),
    )
    .default([]),
});

/**
 * Lectura diaria de sitemaps de la propiedad: URLs enviadas e indexadas, errores y avisos por sitemap.
 * Se guarda en `metric_daily` con `module = seo` y reemplaza el conjunto del día, de modo que repetirla
 * no duplica nada ni deja sitemaps retirados. Con `seo` apagado no sale ninguna petición.
 */
export async function readSitemaps(deps: GscSeoDeps, ids: { workspaceId: string; siteId: string }): Promise<{ sitemaps: number; written: number }> {
  const propiedad = await findGscProperty(deps, ids);
  const crudo = await callGscForSeo(deps, ids, propiedad.accountId, {
    url: `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propiedad.site)}/sitemaps`,
    method: "GET",
  });
  const valido = respuestaSchema.safeParse(crudo);
  if (!valido.success) {
    deps.logger.error({ evento: "seo.sitemaps_ilegibles", ...ids, causa: valido.error.issues[0]?.code }, "Search Console devolvió sitemaps con un formato inesperado");
    throw new Error("Search Console devolvió sitemaps con un formato inesperado.");
  }
  const dia = dayInZone((deps.now ?? (() => new Date()))(), "web:Europe/Madrid");
  const filas: MetricRowInput[] = [];
  for (const mapa of valido.data.sitemap.slice(0, MAX_SITEMAPS)) {
    const fila = (metric: string, value: number): MetricRowInput => ({ siteId: ids.siteId, module: "seo", source: SITEMAPS_SOURCE, metric, dimensionKey: "sitemap", dimensionValue: mapa.path.slice(0, 512), date: dia, value });
    const enviadas = (mapa.contents ?? []).reduce((t, c) => t + (c.submitted ?? 0), 0);
    const indexadas = (mapa.contents ?? []).reduce((t, c) => t + (c.indexed ?? 0), 0);
    filas.push(fila("urls_enviadas", enviadas), fila("urls_indexadas", indexadas), fila("errores", mapa.errors ?? 0), fila("avisos", mapa.warnings ?? 0));
  }
  const resultado = await deps.getData(ids.workspaceId).metrics.replaceDay({ siteId: ids.siteId, module: "seo", source: SITEMAPS_SOURCE, date: dia }, filas);
  return { sitemaps: Math.min(valido.data.sitemap.length, MAX_SITEMAPS), written: resultado.written };
}
