import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { dayInZone } from "../../../shared/sync-schema";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { seoIssue } from "../../db/schema/seo";
import { withSourceLock } from "../../sync/engine";
import { callGscForSeo, findGscProperty, type GscSeoDeps } from "./seo-client";

export const INSPECTION_SOURCE = "gsc_inspection";
/** Tope propio por propiedad y día; la cuota de Google es de 2000 y se deja holgura para otros usos. */
export const INSPECTION_DAILY_LIMIT = 200;
const COUNTER_METRIC = "inspecciones_dia";

const respuestaSchema = z.object({
  inspectionResult: z.object({ indexStatusResult: z.object({ verdict: z.string().max(40).optional(), coverageState: z.string().max(200).optional() }).optional() }).optional(),
});

export interface InspectionSummary {
  inspected: number;
  failed: number;
  /** Se paró por el tope diario: quedan URLs sin inspeccionar hasta mañana. */
  limitReached: boolean;
  usedToday: number;
}

/**
 * Inspección de URL a demanda, solo para URLs de problemas abiertos de la web, con tope diario por
 * propiedad. El contador del día vive en `metric_daily` y se sube antes de cada petición, de modo que un
 * fallo a medias no deja gastar de más. Una URL que falla no corta el resto. Resultado: `indexada` 1 o 0.
 */
export async function inspectIssueUrls(deps: GscSeoDeps, ids: { workspaceId: string; siteId: string }, opciones: { limit?: number } = {}): Promise<InspectionSummary> {
  const propiedad = await findGscProperty(deps, ids);
  const data = deps.getData(ids.workspaceId);
  const dia = dayInZone((deps.now ?? (() => new Date()))(), "web:Europe/Madrid");
  return withSourceLock(deps.db, `sync:${ids.workspaceId}:${ids.siteId}:${INSPECTION_SOURCE}`, async () => {
    const previas = await data.metrics.query({ siteId: ids.siteId, module: "seo", source: INSPECTION_SOURCE, metric: COUNTER_METRIC, from: dia, to: dia });
    let usadas = previas.rows[0]?.value ?? 0;
    const resumen: InspectionSummary = { inspected: 0, failed: 0, limitReached: false, usedToday: usadas };
    const urls = await deps.db
      .selectDistinct({ url: seoIssue.url })
      .from(seoIssue)
      .where(and(eq(seoIssue.workspaceId, ids.workspaceId), eq(seoIssue.siteId, ids.siteId), eq(seoIssue.status, "abierto")))
      .orderBy(asc(seoIssue.url))
      .limit(opciones.limit ?? INSPECTION_DAILY_LIMIT);
    const fila = (metric: string, dimensionKey: string, dimensionValue: string, value: number): MetricRowInput => ({ siteId: ids.siteId, module: "seo", source: INSPECTION_SOURCE, metric, dimensionKey, dimensionValue: dimensionValue.slice(0, 512), date: dia, value });
    for (const { url } of urls) {
      if (usadas >= INSPECTION_DAILY_LIMIT) {
        resumen.limitReached = true;
        break;
      }
      usadas += 1;
      await data.metrics.upsertMany([fila(COUNTER_METRIC, "", "", usadas)]);
      resumen.usedToday = usadas;
      try {
        const crudo = await callGscForSeo(deps, ids, propiedad.accountId, {
          url: "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
          method: "POST",
          body: { inspectionUrl: url, siteUrl: propiedad.site },
        });
        const valido = respuestaSchema.safeParse(crudo);
        const veredicto = valido.success ? valido.data.inspectionResult?.indexStatusResult?.verdict : undefined;
        if (!veredicto) throw new Error("La inspección no trae veredicto.");
        await data.metrics.upsertMany([fila("indexada", "url", url, veredicto === "PASS" ? 1 : 0)]);
        resumen.inspected += 1;
      } catch (error) {
        // El módulo apagado o la credencial caducada cortan todo; el resto se anota por URL y se sigue.
        if (error instanceof Error && (error.name === "ModuleDisabledError" || error.name === "AuthExpiredError")) throw error;
        resumen.failed += 1;
        deps.logger.warn({ evento: "seo.inspeccion_fallida", ...ids, url, err: error }, "No se pudo inspeccionar una URL");
      }
    }
    return resumen;
  });
}
