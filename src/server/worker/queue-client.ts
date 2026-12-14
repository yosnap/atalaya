import type { PgBoss } from "pg-boss";
import { isTaskSource } from "../../shared/connection-sources";
import { collectSyncRequests, type EnqueueSync } from "../sync/collect";
import { runDailyReads } from "../sync/daily";
import { syncSchedules } from "../sync/schedule";
import { z } from "zod";
import { listActiveSeoAudits, podarComprobacionesUptime } from "../db";
import { enqueueUptimeDue } from "../uptime/job";
import { enqueueCwvDue } from "../uptime/cwv-job";
import {
  JOBS,
  auditarGtmJob,
  comprobarEtiquetasJob,
  cruxJob,
  tiposCambioJob,
  evaluarAlertasJob,
  processJob,
  seoAuditoriaLanzarJob,
  seoAuditoriaSondearJob,
  seoPosicionesJob,
  seoCompetidoresJob,
  seoBacklinksJob,
  seoGeoJob,
  seoSearchConsoleJob,
  syncFuenteJob,
  type JobContext,
  type JobDefinition,
} from "./jobs";
import { purgeReportAccess } from "../reports/links";
import { markStaleDeliveries } from "../reports/deliver";
import { processPendingPdfs } from "../reports/pdf/generate";
import { purgeExpiredPdfs } from "../reports/pdf/store";
import { podarCacheGsc } from "../seo/gsc-cache";
import { listOrphanedPending, planDueReports } from "../reports/scheduler";
import { ALL_QUEUES, QUEUE_NAMES } from "./queues";

/** El esquema o las colas de pg-boss no existen: lo crea la migración con el rol propietario. */
export class QueueSchemaMissingError extends Error {
  constructor(detalle: string) {
    super(
      `El esquema de pg-boss no está listo (${detalle}). Ejecuta "bun run db:migrate" con el rol propietario antes de arrancar el trabajador.`,
    );
    this.name = "QueueSchemaMissingError";
  }
}

/** Con `migrate: false` el arranque solo verifica el esquema; también se comprueba que existan las colas. */
export async function startAndVerify(boss: PgBoss): Promise<void> {
  try {
    await boss.start();
  } catch (error) {
    throw new QueueSchemaMissingError(error instanceof Error ? error.message : "esquema no verificable");
  }
  for (const cola of ALL_QUEUES) {
    if (!(await boss.getQueue(cola))) {
      await boss.stop();
      throw new QueueSchemaMissingError(`falta la cola ${cola}`);
    }
  }
}

/** Opciones de reintento comunes: reintentos con espera creciente y un solo trabajo igual en ventana corta. */
const RETRY = { retryLimit: 3, retryDelay: 30, retryBackoff: true, expireInSeconds: 300, singletonSeconds: 300 } as const;

/** Encola un trabajo validando su carga. Dos trabajos iguales dentro de la ventana se funden en uno. */
export async function enqueueJob<S extends JobDefinition>(boss: PgBoss, definicion: S, carga: unknown, extra: { startAfter?: number } = {}): Promise<string | null> {
  const valida = definicion.schema.parse(carga);
  return boss.send(definicion.queue, valida, { ...RETRY, ...definicion.options?.(valida), ...extra, singletonKey: definicion.dedupeKey(valida) });
}

/** Trabajo que atiende cada tarea (sin lector) según su fuente. */
const TASK_JOBS = {
  etiquetas: comprobarEtiquetasJob,
  auditoria_gtm: auditarGtmJob,
  seo_posiciones: seoPosicionesJob,
  seo_competidores: seoCompetidoresJob,
  seo_backlinks: seoBacklinksJob,
  seo_geo: seoGeoJob,
  crux: cruxJob,
  tipos_cambio: tiposCambioJob,
} as const;

/**
 * Encola el paso siguiente de cada auditoría de SEO en curso: `solicitada` lanza el rastreo y las demás lo sondean.
 * Se llama cada minuto; la deduplicación del trabajo (una por auditoría en una ventana de cinco minutos) deja el
 * sondeo en uno cada cinco. Devuelve cuántas auditorías se miraron.
 */
export async function enqueueActiveAudits(boss: PgBoss, contexto: JobContext): Promise<number> {
  const activas = await listActiveSeoAudits(contexto.db);
  for (const a of activas) {
    try {
      await enqueueJob(boss, a.status === "solicitada" ? seoAuditoriaLanzarJob : seoAuditoriaSondearJob, { workspaceId: a.workspaceId, siteId: a.siteId, auditId: a.auditId });
    } catch (error) {
      contexto.logger.error({ evento: "seo.auditoria.encolado_fallido", espacio: a.workspaceId, siteId: a.siteId, auditId: a.auditId, err: error }, "No se pudo encolar el paso de una auditoría");
    }
  }
  return activas.length;
}

const cargaDiaria = z.object({ workspaceId: z.string().trim().min(1) }).strict();

/** Registra un manejador por cola. Cada trabajo del lote se procesa por separado. */
export async function registerWorkers(boss: PgBoss, base: JobContext): Promise<void> {
  const contexto: JobContext = {
    ...base,
    enqueueEvaluation: base.enqueueEvaluation ?? ((carga) => enqueueJob(boss, evaluarAlertasJob, carga)),
    seo: { ...base.seo, enqueueSearchConsole: base.seo?.enqueueSearchConsole ?? ((carga) => enqueueJob(boss, seoSearchConsoleJob, carga)) },
  };
  for (const definicion of JOBS) {
    await boss.work(definicion.queue, { batchSize: 1 }, async (trabajos) => {
      for (const trabajo of trabajos) await processJob(definicion, trabajo.data, contexto, trabajo.id);
    });
    contexto.logger.info({ cola: definicion.queue }, "Cola registrada en el trabajador");
  }
  const encolar: EnqueueSync = (carga, opciones) => {
    if (!isTaskSource(carga.source)) return enqueueJob(boss, syncFuenteJob, carga, opciones);
    const { workspaceId, siteId, syncJobId } = carga as { workspaceId: string; siteId: string; syncJobId: string };
    // La auditoría de SEO no pasa por `sync_job`: la reconciliación de cada minuto la encola.
    if (carga.source === "seo_auditoria") return Promise.resolve(null);
    return enqueueJob(boss, TASK_JOBS[carga.source], { workspaceId, siteId, syncJobId }, opciones);
  };
  await boss.work(QUEUE_NAMES.recogerSolicitudes, { batchSize: 1 }, async () => {
    // Son tareas independientes: si la recogida falla, los horarios se sincronizan igual y se relanza el primer error.
    const fallos: unknown[] = [];
    try {
      await collectSyncRequests(contexto, encolar);
    } catch (error) {
      contexto.logger.error({ evento: "sync.recogida_fallida", err: error }, "La recogida de solicitudes ha fallado");
      fallos.push(error);
    }
    try {
      await enqueueActiveAudits(boss, contexto);
    } catch (error) {
      contexto.logger.error({ evento: "seo.auditorias_fallidas", err: error }, "No se pudieron encolar las auditorías en curso");
      fallos.push(error);
    }
    try {
      const ahora = new Date();
      const alFallar = (evento: string) => (error: unknown, c: { siteId: string }) => contexto.logger.error({ evento, siteId: c.siteId, err: error }, "No se pudo encolar un trabajo de disponibilidad");
      await enqueueUptimeDue(boss, contexto.db, QUEUE_NAMES.uptime, ahora, alFallar("uptime.encolado_fallido"));
      await enqueueCwvDue(boss, contexto.db, QUEUE_NAMES.cwvUrls, ahora, alFallar("cwv.encolado_fallido"));
    } catch (error) {
      contexto.logger.error({ evento: "uptime.recogida_fallida", err: error }, "No se pudieron encolar las comprobaciones de disponibilidad");
      fallos.push(error);
    }
    try {
      await syncSchedules(boss, contexto.db, contexto.logger);
    } catch (error) {
      contexto.logger.error({ evento: "sync.horarios_fallidos", err: error }, "La sincronización de horarios ha fallado");
      fallos.push(error);
    }
    if (fallos.length > 0) throw fallos[0];
  });
  contexto.logger.info({ cola: QUEUE_NAMES.recogerSolicitudes }, "Cola registrada en el trabajador");
  await boss.work(QUEUE_NAMES.lecturaDiaria, { batchSize: 1 }, async (trabajos) => {
    for (const trabajo of trabajos) {
      const carga = cargaDiaria.safeParse(trabajo.data);
      if (!carga.success) {
        contexto.logger.error({ evento: "trabajo.carga_invalida", cola: QUEUE_NAMES.lecturaDiaria, trabajoId: trabajo.id }, "Trabajo descartado: la carga no es válida");
        continue;
      }
      await runDailyReads(carga.data.workspaceId, contexto, encolar);
    }
  });
  contexto.logger.info({ cola: QUEUE_NAMES.lecturaDiaria }, "Cola registrada en el trabajador");
  await registerReportJobs(boss, contexto);
  await syncSchedules(boss, contexto.db, contexto.logger);
  // Cada minuto; `key` evita duplicar el horario al reiniciar.
  await boss.schedule(QUEUE_NAMES.recogerSolicitudes, "* * * * *", {}, { key: "recoger-solicitudes" });
}

/**
 * Planificador de informes (cada minuto) y purga de accesos caducados (cada día a las 03:30 de Madrid). Ninguna de
 * las dos lleva espacio en la carga: recorren todos los espacios con el rol del trabajador y cada informe se trata
 * dentro de su propio espacio. El envío de cada informe es un trabajo aparte con su `workspaceId`.
 */
export async function registerReportJobs(boss: PgBoss, contexto: JobContext): Promise<void> {
  await boss.work(QUEUE_NAMES.informesPlanificar, { batchSize: 1 }, async () => {
    const incierto = await markStaleDeliveries(contexto.db);
    if (incierto > 0) contexto.logger.warn({ evento: "informes.envios_inciertos", total: incierto }, "Envíos de informe sin confirmar tras 23 horas");
    const ahora = new Date();
    const planificados = await planDueReports(contexto.db, ahora, contexto.logger);
    // Los pendientes huérfanos (el proceso cayó antes de encolar) se reencolan con la misma clave: sin duplicados.
    const huerfanos = await listOrphanedPending(contexto.db, ahora);
    const envios = [...planificados, ...huerfanos.filter((h) => !planificados.some((p) => p.id === h.id))];
    for (const envio of envios) {
      await boss.send(QUEUE_NAMES.informeEnviar, { workspaceId: envio.workspaceId, deliveryId: envio.id }, { ...RETRY, singletonKey: envio.id });
    }
  });
  await boss.work(QUEUE_NAMES.informesPurgar, { batchSize: 1 }, async () => {
    const purgados = await purgeReportAccess(contexto.db);
    const pdf = await purgeExpiredPdfs(contexto.db);
    const cacheGsc = await podarCacheGsc(contexto.db);
    contexto.logger.info({ evento: "informes.purga", ...purgados, pdf, cacheGsc }, "Accesos, PDF de informe y caché de Search Console caducados purgados");
  });
  // La web solo deja filas pendientes: el trabajador las recoge cada minuto y genera el PDF con el navegador aislado.
  await boss.work(QUEUE_NAMES.informePdf, { batchSize: 1 }, async () => {
    const runner = contexto.pdfRunner ?? { run: async () => ({ ok: false as const, code: "sin_navegador_pdf" }) };
    await processPendingPdfs({ db: contexto.db, getData: contexto.getData, runner, logger: contexto.logger });
  });
  contexto.logger.info({ colas: [QUEUE_NAMES.informesPlanificar, QUEUE_NAMES.informesPurgar, QUEUE_NAMES.informePdf] }, "Colas de informes registradas en el trabajador");
  await boss.schedule(QUEUE_NAMES.informesPlanificar, "* * * * *", {}, { key: "informes-planificar" });
  await boss.schedule(QUEUE_NAMES.informePdf, "* * * * *", {}, { key: "informe-pdf" });
  await boss.work(QUEUE_NAMES.uptimePodar, { batchSize: 1 }, async () => {
    const borradas = await podarComprobacionesUptime(contexto.db, new Date());
    contexto.logger.info({ evento: "uptime.poda", borradas }, "Comprobaciones de disponibilidad de más de 90 días borradas");
  });
  await boss.schedule(QUEUE_NAMES.uptimePodar, "40 3 * * *", {}, { key: "uptime-podar", tz: "Europe/Madrid" });
  await boss.schedule(QUEUE_NAMES.informesPurgar, "30 3 * * *", {}, { key: "informes-purgar", tz: "Europe/Madrid" });
}
