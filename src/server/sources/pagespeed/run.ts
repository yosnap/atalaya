import { z } from "zod";
import { ModuleDisabledError } from "../../connectors/connector";
import { NotFoundError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { isModuleActive } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { addDays, dayInZone } from "../../../shared/sync-schema";
import { GOOGLE_PUBLIC_KEY_MISSING_NOTICE, createGooglePublicRequester, isGooglePublicDataEnabled } from "../google-public/requester";
import { errorFromGoogleResponse } from "../google/errors";
import type { CruxDeps } from "../crux/reader";

export const PAGESPEED_SOURCE = "pagespeed";
/** Páginas con más clics que se miden además de la portada. */
export const PAGESPEED_TOP_PAGES = 5;

const auditoria = z.object({ numericValue: z.number().finite().nonnegative().optional() }).optional();
const respuestaSchema = z.object({
  lighthouseResult: z.object({
    categories: z.object({ performance: z.object({ score: z.number().min(0).max(1).nullable().optional() }).optional() }).optional(),
    audits: z.object({ "largest-contentful-paint": auditoria, "cumulative-layout-shift": auditoria, "total-blocking-time": auditoria }).partial(),
  }),
});

export interface PageSpeedResult {
  status: "ok" | "sin_clave";
  notice?: string;
  /** URLs medidas con éxito y URLs que fallaron (se anotan en el registro, no cortan el resto). */
  measured: string[];
  failed: string[];
  written: number;
}

/** Portada más las páginas con más clics de Search Console en los últimos 28 días. */
export async function pickPageSpeedUrls(deps: CruxDeps, ids: { workspaceId: string; siteId: string }, domain: string, hoy: string): Promise<string[]> {
  const lectura = await deps.getData(ids.workspaceId).metrics.query({ siteId: ids.siteId, module: "seo", sharedSource: true, source: "search_console", metric: "clics", from: addDays(hoy, -28), to: hoy });
  const clics = new Map<string, number>();
  for (const f of lectura.rows) {
    if (f.dimensionKey !== "pagina" || !/^https?:\/\//.test(f.dimensionValue)) continue;
    clics.set(f.dimensionValue, (clics.get(f.dimensionValue) ?? 0) + f.value);
  }
  const portada = `https://${domain}/`;
  const top = [...clics.entries()].filter(([url]) => url !== portada).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, PAGESPEED_TOP_PAGES).map(([url]) => url);
  return [portada, ...top];
}

/**
 * PageSpeed a demanda (datos de laboratorio) para la portada y las páginas con más clics. Guarda con
 * `module = seo` y `source = pagespeed`, separado de CrUX (datos de campo). Una URL que falla se anota y no
 * corta el resto; una cuota agotada sí lo corta. Sin clave o con `seo` apagado no sale nada.
 */
export async function runPageSpeed(deps: CruxDeps, ids: { workspaceId: string; siteId: string }, urls?: string[]): Promise<PageSpeedResult> {
  if (!isGooglePublicDataEnabled(deps.apiKey)) return { status: "sin_clave", notice: GOOGLE_PUBLIC_KEY_MISSING_NOTICE, measured: [], failed: [], written: 0 };
  if (!(await isModuleActive(deps.db, { ...ids, module: "seo" }))) throw new ModuleDisabledError("seo");
  const data = deps.getData(ids.workspaceId);
  const web = await data.sites.get(ids.siteId);
  if (!web) throw new NotFoundError("La web no existe en este espacio.");
  const dia = dayInZone((deps.now ?? (() => new Date()))(), "web:Europe/Madrid");
  const objetivos = urls ?? (await pickPageSpeedUrls(deps, ids, web.domain, dia));
  const requester = createGooglePublicRequester({ transport: deps.transport, apiKey: deps.apiKey });
  const resultado: PageSpeedResult = { status: "ok", measured: [], failed: [], written: 0 };
  for (const url of objetivos) {
    try {
      const consulta = new URLSearchParams({ url, strategy: "mobile", category: "performance" });
      const respuesta = await requester(ids, { url: `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${consulta.toString()}`, method: "GET" });
      const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
      if (fallo) throw fallo;
      let json: unknown;
      try {
        json = JSON.parse(respuesta.body);
      } catch {
        json = undefined;
      }
      const valido = respuestaSchema.safeParse(json);
      if (!valido.success) throw new TransientError("PageSpeed devolvió una respuesta que no se puede leer.", respuesta.status);
      const { audits, categories } = valido.data.lighthouseResult;
      const fila = (metric: string, value: number): MetricRowInput => ({ siteId: ids.siteId, module: "seo", source: PAGESPEED_SOURCE, metric, dimensionKey: "pagina", dimensionValue: url.slice(0, 512), date: dia, value });
      const filas: MetricRowInput[] = [];
      const puntuacion = categories?.performance?.score;
      if (typeof puntuacion === "number") filas.push(fila("lab_rendimiento", Math.round(puntuacion * 100)));
      if (audits["largest-contentful-paint"]?.numericValue !== undefined) filas.push(fila("lab_lcp", audits["largest-contentful-paint"].numericValue));
      if (audits["cumulative-layout-shift"]?.numericValue !== undefined) filas.push(fila("lab_cls", audits["cumulative-layout-shift"].numericValue));
      if (audits["total-blocking-time"]?.numericValue !== undefined) filas.push(fila("lab_tbt", audits["total-blocking-time"].numericValue));
      if (filas.length === 0) throw new TransientError("PageSpeed no trajo ninguna métrica.");
      resultado.written += (await data.metrics.upsertMany(filas)).written;
      resultado.measured.push(url);
    } catch (error) {
      if (error instanceof ModuleDisabledError || error instanceof QuotaExceededError) throw error;
      resultado.failed.push(url);
      deps.logger.warn({ evento: "seo.pagespeed_fallida", ...ids, url, err: error }, "No se pudo medir una URL con PageSpeed");
    }
  }
  deps.logger.info({ evento: "seo.pagespeed", ...ids, medidas: resultado.measured.length, fallidas: resultado.failed.length }, "PageSpeed terminado");
  return resultado;
}
