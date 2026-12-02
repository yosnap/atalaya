import { AVAILABILITY_METRIC, RESPONSE_TIME_METRIC, TAG_CHECK_SOURCE, type TaskPayload } from "../../../shared/tag-check";
import type { MetricRowInput } from "../../db/repositories/metrics";
import type { TagCheckMode } from "../../../shared/connection-sources";
import type { TagFinding } from "../../../shared/tag-check";
import { isModuleActive } from "../../db";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import type { JobContext } from "../../worker/jobs";
import { analyzeBrowserResult, BROWSER_UNCONFIRMED_FINDING } from "./browser-findings";
import { createTagChecker, resolvePageUrl, type ExpectedTags, type PageResult } from "./checker";

const diaUtc = (d: Date) => d.toISOString().slice(0, 10);
const media = (valores: number[]) => (valores.length === 0 ? undefined : valores.reduce((a, b) => a + b, 0) / valores.length);

/** Métricas del día: disponibilidad (0 a 1) y tiempo de respuesta medio, en total y por página. */
export function metricsOfChecks(siteId: string, date: string, resultados: PageResult[]): MetricRowInput[] {
  const base = { siteId, module: "analiticas" as const, source: TAG_CHECK_SOURCE, date };
  const filas: MetricRowInput[] = [];
  const tiempos = resultados.flatMap((r) => (r.durationMs === null ? [] : [r.durationMs]));
  filas.push({ ...base, metric: AVAILABILITY_METRIC, value: media(resultados.map((r) => (r.available ? 1 : 0))) ?? 0 });
  const total = media(tiempos);
  if (total !== undefined) filas.push({ ...base, metric: RESPONSE_TIME_METRIC, value: Math.round(total) });
  for (const r of resultados) {
    filas.push({ ...base, metric: AVAILABILITY_METRIC, dimensionKey: "pagina", dimensionValue: r.url.slice(0, 512), value: r.available ? 1 : 0 });
    if (r.durationMs !== null) filas.push({ ...base, metric: RESPONSE_TIME_METRIC, dimensionKey: "pagina", dimensionValue: r.url.slice(0, 512), value: r.durationMs });
  }
  return filas;
}

/**
 * Trabajo del comprobador de etiquetas de una web: páginas clave (por defecto la portada), GET de solo
 * lectura por HTML, `tag_check` y métricas del día. Idempotente (rehacerlo el mismo día reemplaza las
 * métricas), con un solo trabajo a la vez por web y fuente, y aislado: un fallo se anota en su registro.
 */
export async function runTagCheckTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "etiquetas.comprobacion", espacio: carga.workspaceId, siteId: carga.siteId, fuente: TAG_CHECK_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== TAG_CHECK_SOURCE) {
    logger.warn({ ...base, causa: "registro-inexistente" }, "Comprobación descartada: su registro no existe en el espacio");
    return;
  }
  if (registro.status === "completado") {
    logger.info({ ...base, causa: "ya-completado" }, "Comprobación omitida: ya se completó");
    return;
  }
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${TAG_CHECK_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      const web = await data.sites.get(carga.siteId);
      if (!web) {
        await data.syncJobs.markFailed(carga.syncJobId, "web_inexistente", "La web ya no existe en el espacio.");
        return;
      }
      const conexiones = (await data.connections.list(carga.siteId)).filter((c) => c.status === "active");
      const ga4 = conexiones.find((c) => c.source === "ga4");
      const ids = ga4?.resourceMeta?.["measurementIds"];
      const esperado: ExpectedTags = {
        expected: { ga4: !!ga4, gtm: conexiones.some((c) => c.source === "gtm"), clarity: conexiones.some((c) => c.source === "clarity") },
        linkedGa4Ids: Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : undefined,
      };
      const guardadas = (await data.siteKeyPages.list(carga.siteId)).map((p) => p.url);
      const urls = [...new Set((guardadas.length > 0 ? guardadas : ["/"]).flatMap((u) => resolvePageUrl(web.domain, u) ?? []))];
      const comprobador = createTagChecker({ db: contexto.db, transport: contexto.transport });
      const alcance = { workspaceId: carga.workspaceId, siteId: carga.siteId };
      const resultados: PageResult[] = [];
      const guardar: { url: string; httpStatus: number | null; durationMs: number | null; findings: TagFinding[]; mode: TagCheckMode }[] = [];
      for (const url of urls) {
        const r = await comprobador.checkPage(alcance, url, esperado);
        resultados.push(r);
        let hallazgos = r.findings;
        let modo: TagCheckMode = "html";
        // Con navegador solo si el HTML respondió bien y el módulo sigue activo; cualquier fallo cae al respaldo en HTML.
        if (contexto.browserRunner && r.detected && (await isModuleActive(contexto.db, { ...alcance, module: "analiticas" }))) {
          const visita = await contexto.browserRunner.run(r.url);
          if (visita.ok) {
            hallazgos = [...r.findings, ...analyzeBrowserResult(visita.result, r.detected, esperado)];
            modo = "navegador";
          } else {
            hallazgos = [...r.findings, BROWSER_UNCONFIRMED_FINDING];
            logger.warn({ ...base, causa: visita.code }, "El navegador no pudo comprobar la página: se queda el resultado por HTML");
          }
        }
        guardar.push({ url: r.url, httpStatus: r.httpStatus, durationMs: r.durationMs, findings: hallazgos, mode: modo });
      }
      const guardado = await data.tagChecks.record(carga.siteId, guardar);
      if (guardado === undefined) {
        await data.syncJobs.markFailed(carga.syncJobId, "modulo_apagado", "El módulo de analíticas estaba apagado.");
        return;
      }
      const dia = diaUtc(new Date());
      const escritas = (await data.metrics.replaceDay({ siteId: carga.siteId, module: "analiticas", source: TAG_CHECK_SOURCE, date: dia }, metricsOfChecks(carga.siteId, dia, resultados))).written;
      await data.syncJobs.markCompleted(carga.syncJobId, escritas);
      logger.info({ ...base, paginas: resultados.length, filas: escritas }, "Comprobación de etiquetas completada");
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}
