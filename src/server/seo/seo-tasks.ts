import type { TaskPayload } from "../../shared/tag-check";
import { dayInZone } from "../../shared/sync-schema";
import { readCrux, CRUX_SOURCE, type CruxDeps } from "../sources/crux/reader";
import { getGooglePublicKey } from "../sources/google-public/account";
import { runPageSpeed } from "../sources/pagespeed/run";
import { readSitemaps } from "../sources/search-console/sitemaps";
import { inspectIssueUrls } from "../sources/search-console/inspection";
import type { GscSeoDeps } from "../sources/search-console/seo-client";
import { registrarFallo, withSourceLock } from "../sync/engine";
import type { JobContext } from "../worker/jobs";
import { runAuditStep, type AuditStepResult } from "./audit-job";

/** Carga de los pasos de una auditoría: el espacio, la web y la auditoría concreta. */
export interface AuditPayload {
  workspaceId: string;
  siteId: string;
  auditId: string;
}

/** Día de la semana (0 domingo) en Madrid de un día `AAAA-MM-DD`. */
const diaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();

/**
 * Lectura diaria de Core Web Vitals de una web: CrUX del origen y, los lunes, PageSpeed (laboratorio) de la
 * portada y las páginas con más clics. Sin clave de Google no sale nada y el registro se cierra sin filas.
 * Un solo trabajo por web y fuente; el fallo queda anotado en su `sync_job`.
 */
export async function runCruxTask(carga: TaskPayload, contexto: JobContext, now: () => Date = () => new Date()): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "seo.crux", espacio: carga.workspaceId, siteId: carga.siteId, fuente: CRUX_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== CRUX_SOURCE || registro.status === "completado") {
    logger.warn({ ...base, causa: "registro-inexistente-o-completado" }, "Lectura de CrUX descartada");
    return;
  }
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${CRUX_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      // La clave de las APIs públicas se resuelve por espacio desde la cuenta de Integraciones (cifrada); sin
      // cuenta, CrUX y PageSpeed quedan desactivados sin hacer ninguna petición.
      const apiKey = await getGooglePublicKey({ db: contexto.db, getData, transport: contexto.transport }, carga.workspaceId);
      const deps: CruxDeps = { db: contexto.db, getData, transport: contexto.transport, apiKey, logger, now };
      const ids = { workspaceId: carga.workspaceId, siteId: carga.siteId };
      const crux = await readCrux(deps, ids);
      let escritas = crux.written;
      if (crux.status === "ok" && diaSemana(dayInZone(now(), "web:Europe/Madrid")) === 1) {
        const laboratorio = await runPageSpeed(deps, ids);
        escritas += laboratorio.written;
        if (laboratorio.failed.length > 0) logger.warn({ ...base, falladas: laboratorio.failed.length }, "PageSpeed no pudo medir algunas páginas");
      }
      await data.syncJobs.markCompleted(carga.syncJobId, escritas);
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}

/**
 * Lecturas de Search Console propias del módulo SEO: sitemaps e inspección de las URLs de problemas abiertos
 * (con su tope diario). Cada una falla por separado; si alguna falla se relanza el primer error para reintentar.
 * Sin cliente OAuth de Google no hay tokens y no se lee nada.
 */
export async function runSeoSearchConsole(carga: { workspaceId: string; siteId: string }, contexto: JobContext, now: () => Date = () => new Date()): Promise<void> {
  const { logger } = contexto;
  const tokens = contexto.seo?.googleTokens;
  const base = { evento: "seo.search_console", espacio: carga.workspaceId, siteId: carga.siteId };
  if (!tokens) {
    logger.warn({ ...base, causa: "sin-google" }, "Search Console de SEO omitida: no hay cliente OAuth de lectura de Google");
    return;
  }
  const deps: GscSeoDeps = { db: contexto.db, getData: contexto.getData, transport: contexto.transport, tokens, logger, now };
  const fallos: unknown[] = [];
  for (const [paso, ejecutar] of [
    ["sitemaps", () => readSitemaps(deps, carga)],
    ["inspeccion", () => inspectIssueUrls(deps, carga)],
  ] as const) {
    try {
      await ejecutar();
    } catch (error) {
      logger.error({ ...base, paso, err: error }, "Un paso de Search Console de SEO ha fallado");
      fallos.push(error);
    }
  }
  if (fallos.length > 0) throw fallos[0];
}

/**
 * Un paso de la auditoría. Si pide esperar, no se hace nada más: la reconciliación de cada minuto vuelve a
 * encolar las auditorías en curso, y la deduplicación del trabajo deja un sondeo cada cinco minutos.
 */
export async function runAuditJob(carga: AuditPayload, contexto: JobContext): Promise<AuditStepResult> {
  const resultado = await runAuditStep(carga, contexto);
  contexto.logger.info({ evento: "seo.auditoria.paso", espacio: carga.workspaceId, siteId: carga.siteId, auditId: carga.auditId, resultado }, "Paso de auditoría procesado");
  return resultado;
}
