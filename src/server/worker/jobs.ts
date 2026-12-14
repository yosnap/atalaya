import type { PdfRunner } from "../reports/pdf/pdf-runner";
import { z } from "zod";
import { generarResumenDeInforme } from "../reports/ai-summary-job";
import { resolveBranding } from "../reports/branding";
import { ModuleDisabledError, type ConnectorTransport } from "../connectors/connector";
import { createSiteAvailabilityConnector } from "../connectors/site-availability";
import { isModuleActive, type Database, type ModuleName, type WorkspaceData } from "../db";
import type { Logger } from "pino";
import type { SourceReader } from "../connectors/source-reader";
import type { SendOptions } from "pg-boss";
import { syncSourcePayloadSchema } from "../../shared/sync-schema";
import { evaluateSiteAlerts } from "../alerts/evaluate";
import { runSourceSync, markSyncDiscarded } from "../sync/engine";
import { taskPayloadSchema } from "../../shared/tag-check";
import { runGtmAuditTask } from "../sources/gtm/job";
import type { createGtmAuditor } from "../sources/gtm/reader";
import type { BrowserRunner } from "../sources/tag-check/browser-runner";
import { runTagCheckTask } from "../sources/tag-check/job";
import { runRanksTask } from "../sources/dataforseo/ranks-job";
import { runGeoTask } from "../sources/dataforseo/geo-job";
import { runBacklinksTask, runCompetitorsTask } from "../sources/dataforseo/competitors-job";
import { runFxRatesTask } from "../sources/fx/job";
import { runAuditJob, runCruxTask, runSeoSearchConsole } from "../seo/seo-tasks";
import type { GscSeoDeps } from "../sources/search-console/seo-client";
import { Keyring } from "../crypto/keyring";
import { getEnv } from "../env";
import { deliverReport, DELIVERY_MAX_ATTEMPTS } from "../reports/deliver";
import { QUEUE_NAMES } from "./queues";
import { cargaUptimeSchema, runUptimeCheck } from "../uptime/job";
import { cargaCwvSchema, runCwvUrls } from "../uptime/cwv-job";
import { INSPECTION_JOB_EXPIRE_SECONDS } from "../sources/search-console/inspection";
import { CWV_TRABAJO_EXPIRA_S } from "../../shared/disponibilidad";

/** Todo trabajo lleva el espacio de trabajo en su carga: sin él no se procesa. */
const workspaceId = z.string().trim().min(1, "La carga del trabajo necesita el espacio de trabajo.");

export interface JobContext {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger: Logger;
  /** Lectores de fuente por nombre de fuente. Una fuente sin lector registrado no se lee. */
  readers?: ReadonlyMap<string, SourceReader<never>>;
  /** Auditor de GTM del trabajador; sin él (sin cliente OAuth de Google) la auditoría se anota como `sin_lector`. */
  gtmAuditor?: ReturnType<typeof createGtmAuditor>;
  /** Navegador del comprobador de etiquetas; sin él (interruptor apagado o sin Chromium) solo se comprueba el HTML. */
  browserRunner?: BrowserRunner;
  /** Generador de PDF de informes; sin él (sin Chromium empaquetado) los PDF pedidos quedan como fallidos. */
  pdfRunner?: PdfRunner;
  /** Encola la evaluación de alertas de una web; el motor de lectura lo llama tras cada lectura. Sin él no se encola. */
  enqueueEvaluation?: (carga: { workspaceId: string; siteId: string; trigger: string }) => Promise<unknown>;
  /** Piezas del módulo SEO del trabajador. Sin cada una, su lectura se omite con un aviso en el registro. */
  seo?: {
    /** Tokens de lectura de Google (Search Console); sin cliente OAuth no hay. */
    googleTokens?: GscSeoDeps["tokens"];
    /** Encola la lectura de Search Console propia de SEO de una web. */
    enqueueSearchConsole?: (carga: { workspaceId: string; siteId: string; day: string }) => Promise<unknown>;
  };
}

/** Módulo del que depende un trabajo: fijo, o calculado con la carga (la fuente decide el módulo). */
export type JobModule<C> = ModuleName | ((carga: C, contexto: JobContext) => ModuleName | undefined);

export interface JobDefinition<S extends z.ZodType<{ workspaceId: string; siteId?: string }> = z.ZodType<{ workspaceId: string; siteId?: string }>> {
  queue: string;
  schema: S;
  /** Módulo que debe estar activo en el espacio (y en la web, si la carga la lleva) para ejecutar. */
  module?: JobModule<z.output<S>>;
  /** Opciones de pg-boss propias del trabajo (caducidad, reintentos); mandan sobre las comunes. */
  options?: (carga: z.output<S>) => Pick<SendOptions, "expireInSeconds" | "retryLimit" | "retryDelay">;
  /** Se llama cuando el trabajo se descarta por módulo apagado, para dejar constancia en su registro. */
  onDiscard?: (carga: z.output<S>, contexto: JobContext, causa: "modulo-apagado") => Promise<void>;
  /** Clave que evita encolar dos veces el mismo trabajo mientras el anterior sigue reciente. */
  dedupeKey: (carga: z.output<S>) => string;
  run: (carga: z.output<S>, contexto: JobContext) => Promise<void>;
}

export const defineJob = <S extends z.ZodType<{ workspaceId: string; siteId?: string }>>(job: JobDefinition<S>): JobDefinition<S> => job;

/** Comprobación del propio trabajador: lee con el rol de permisos mínimos y deja constancia. */
export const comprobacionJob = defineJob({
  queue: QUEUE_NAMES.comprobacion,
  schema: z.object({ workspaceId }).strict(),
  dedupeKey: (carga) => carga.workspaceId,
  run: async (carga, { getData, logger }) => {
    const seoActivo = await getData(carga.workspaceId).modules.isActive("seo");
    logger.info({ evento: "trabajo.comprobacion", espacio: carga.workspaceId, seoActivo }, "Comprobación del trabajador procesada");
  },
});

/** Comprueba que una web responde. Ligado al módulo `seo`: con el módulo apagado no sale a la red. */
export const comprobarWebJob = defineJob({
  queue: QUEUE_NAMES.comprobarWeb,
  schema: z.object({ workspaceId, siteId: z.uuid() }).strict(),
  module: "seo",
  dedupeKey: (carga) => `${carga.workspaceId}:${carga.siteId}`,
  run: async (carga, { db, getData, transport, logger }) => {
    const web = await getData(carga.workspaceId).sites.get(carga.siteId);
    if (!web) {
      logger.warn({ evento: "trabajo.descartado", causa: "web-inexistente", espacio: carga.workspaceId, siteId: carga.siteId }, "Trabajo descartado: la web ya no existe en el espacio");
      return;
    }
    const conector = createSiteAvailabilityConnector({ db, transport });
    const resultado = await conector.check({ workspaceId: carga.workspaceId, siteId: web.id }, web.domain);
    logger.info({ evento: "trabajo.comprobar-web", espacio: carga.workspaceId, siteId: web.id, estado: resultado.status }, "Web comprobada");
  },
});

/**
 * Lectura de una fuente de una web en un rango. El módulo es el del lector de la fuente. La clave de
 * deduplicación incluye tipo y rango: una relectura no se descarta por coincidir con la diaria. La
 * exclusión de un solo trabajo activo por web y fuente la da un bloqueo consultivo dentro del motor.
 */
export const syncFuenteJob = defineJob({
  queue: QUEUE_NAMES.syncFuente,
  schema: syncSourcePayloadSchema,
  module: (carga, contexto) => contexto.readers?.get(carga.source)?.module,
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.source, c.kind, c.rangeFrom, c.rangeTo].join(":"),
  options: (c) => ({ expireInSeconds: c.kind === "relleno" ? 1800 : 900 }),
  onDiscard: markSyncDiscarded,
  run: runSourceSync,
});

const taskDedupeKey = (fuente: string) => (c: { workspaceId: string; siteId: string; syncJobId: string }) => [c.workspaceId, c.siteId, fuente, c.syncJobId].join(":");

/** Comprobador de etiquetas por HTML de una web (módulo `analiticas`). */
export const comprobarEtiquetasJob = defineJob({
  queue: QUEUE_NAMES.comprobarEtiquetas,
  schema: taskPayloadSchema,
  module: "analiticas",
  dedupeKey: taskDedupeKey("etiquetas"),
  options: () => ({ expireInSeconds: 900 }),
  onDiscard: async (c, { getData }, causa) => {
    await getData(c.workspaceId).syncJobs.markFailed(c.syncJobId, `descartado_${causa.replace(/-/g, "_")}`, "El módulo de analíticas estaba apagado al empezar.");
  },
  run: runTagCheckTask,
});

/** Auditoría diaria de solo lectura del contenedor de GTM de una web (módulo `analiticas`). */
export const auditarGtmJob = defineJob({
  queue: QUEUE_NAMES.auditarGtm,
  schema: taskPayloadSchema,
  module: "analiticas",
  dedupeKey: taskDedupeKey("auditoria_gtm"),
  options: () => ({ expireInSeconds: 900 }),
  onDiscard: async (c, { getData }, causa) => {
    await getData(c.workspaceId).syncJobs.markFailed(c.syncJobId, `descartado_${causa.replace(/-/g, "_")}`, "El módulo de analíticas estaba apagado al empezar.");
  },
  run: runGtmAuditTask,
});

/**
 * Evaluación de las reglas de alerta de una web tras una lectura. Solo lee la base de datos:
 * no sale a la red. `trigger` distingue evaluaciones seguidas para que la deduplicación no se coma una lectura posterior.
 */
export const evaluarAlertasJob = defineJob({
  queue: QUEUE_NAMES.evaluarAlertas,
  schema: z.object({ workspaceId, siteId: z.uuid(), trigger: z.string().trim().min(1).max(80) }).strict(),
  // Sin puerta de módulo: cada regla comprueba el suyo (analíticas o campañas) y se salta si está apagado.
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.trigger].join(":"),
  options: () => ({ expireInSeconds: 300 }),
  run: async (carga, { getData, logger }) => {
    const informe = await evaluateSiteAlerts(getData(carga.workspaceId), carga.siteId);
    logger.info({ evento: "alertas.evaluadas", espacio: carga.workspaceId, siteId: carga.siteId, reglas: informe.length, sinEvaluar: informe.filter((r) => r.reason).map((r) => `${r.kind}:${r.reason}`) }, "Reglas de alerta evaluadas");
  },
});

const descartarSeo = async (c: { workspaceId: string; syncJobId: string }, { getData }: JobContext, causa: "modulo-apagado") => {
  await getData(c.workspaceId).syncJobs.markFailed(c.syncJobId, `descartado_${causa.replace(/-/g, "_")}`, "El módulo SEO estaba apagado al empezar.");
};

/** Lectura diaria de posiciones (DataForSEO) de una web, con tope de presupuesto mensual. */
export const seoPosicionesJob = defineJob({
  queue: QUEUE_NAMES.seoPosiciones,
  schema: taskPayloadSchema,
  module: "seo",
  dedupeKey: taskDedupeKey("seo_posiciones"),
  options: () => ({ expireInSeconds: 1800 }),
  onDiscard: descartarSeo,
  run: runRanksTask,
});

/** Lectura semanal de los competidores activos de una web (DataForSEO Labs), con tope de presupuesto mensual. */
export const seoCompetidoresJob = defineJob({
  queue: QUEUE_NAMES.seoCompetidores,
  schema: taskPayloadSchema,
  module: "seo",
  dedupeKey: taskDedupeKey("seo_competidores"),
  options: () => ({ expireInSeconds: 1800 }),
  onDiscard: descartarSeo,
  run: runCompetitorsTask,
});

/** Lectura mensual de backlinks de una web (DataForSEO Backlinks), con tope de presupuesto mensual. */
export const seoBacklinksJob = defineJob({
  queue: QUEUE_NAMES.seoBacklinks,
  schema: taskPayloadSchema,
  module: "seo",
  dedupeKey: taskDedupeKey("seo_backlinks"),
  options: () => ({ expireInSeconds: 1800 }),
  onDiscard: descartarSeo,
  run: runBacklinksTask,
});

/** Visibilidad en IA: preguntas a modelos de lenguaje cada semana, con tope de presupuesto mensual. */
export const seoGeoJob = defineJob({
  queue: QUEUE_NAMES.seoGeo,
  schema: taskPayloadSchema,
  module: "seo",
  dedupeKey: taskDedupeKey("seo_geo"),
  options: () => ({ expireInSeconds: 1800 }),
  onDiscard: descartarSeo,
  run: runGeoTask,
});

/** Core Web Vitals diarios de una web: CrUX del origen y PageSpeed semanal. */
export const cruxJob = defineJob({
  queue: QUEUE_NAMES.crux,
  schema: taskPayloadSchema,
  module: "seo",
  dedupeKey: taskDedupeKey("crux"),
  options: () => ({ expireInSeconds: 900 }),
  onDiscard: descartarSeo,
  run: (carga, contexto) => runCruxTask(carga, contexto),
});

/** Tipos de cambio del BCE para convertir el gasto de las cuentas que no están en euros (módulo `campanas`). */
export const tiposCambioJob = defineJob({
  queue: QUEUE_NAMES.tiposCambio,
  schema: taskPayloadSchema,
  module: "campanas",
  dedupeKey: taskDedupeKey("tipos_cambio"),
  options: () => ({ expireInSeconds: 900 }),
  onDiscard: async (c, { getData }, causa) => {
    await getData(c.workspaceId).syncJobs.markFailed(c.syncJobId, `descartado_${causa.replace(/-/g, "_")}`, "El módulo de campañas estaba apagado al empezar.");
  },
  run: runFxRatesTask,
});

/** Comprobación de disponibilidad de una web (módulo SEO). Una por web y franja del intervalo; las caídas no envían correo. */
export const uptimeJob = defineJob({
  queue: QUEUE_NAMES.uptime,
  schema: cargaUptimeSchema,
  module: "seo",
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.slot].join(":"),
  options: () => ({ expireInSeconds: 120, retryLimit: 0 }),
  run: (carga, contexto) => runUptimeCheck(carga, contexto),
});

/** Lectura diaria de Core Web Vitals de las páginas vigiladas de una web (módulo SEO). */
export const cwvUrlsJob = defineJob({
  queue: QUEUE_NAMES.cwvUrls,
  schema: cargaCwvSchema,
  module: "seo",
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.day].join(":"),
  options: () => ({ expireInSeconds: CWV_TRABAJO_EXPIRA_S }),
  run: async (carga, contexto) => {
    await runCwvUrls(carga, contexto);
  },
});

/** Sitemaps e inspección de URL de Search Console para SEO. Uno por web y día. */
export const seoSearchConsoleJob = defineJob({
  queue: QUEUE_NAMES.seoSearchConsole,
  schema: z.object({ workspaceId, siteId: z.uuid(), day: z.iso.date() }).strict(),
  module: "seo",
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.day].join(":"),
  options: () => ({ expireInSeconds: INSPECTION_JOB_EXPIRE_SECONDS }),
  run: (carga, contexto) => runSeoSearchConsole(carga, contexto),
});

const auditSchema = z.object({ workspaceId, siteId: z.uuid(), auditId: z.uuid() }).strict();

/** Primer paso de una auditoría solicitada: reserva el gasto y lanza el rastreo en DataForSEO. */
export const seoAuditoriaLanzarJob = defineJob({
  queue: QUEUE_NAMES.seoAuditoriaLanzar,
  schema: auditSchema,
  module: "seo",
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.auditId].join(":"),
  options: () => ({ expireInSeconds: 900 }),
  run: async (carga, contexto) => {
    await runAuditJob(carga, contexto);
  },
});

/** Sondeo cada cinco minutos de una auditoría ya lanzada: recoge el resultado y registra los problemas. */
export const seoAuditoriaSondearJob = defineJob({
  queue: QUEUE_NAMES.seoAuditoriaSondear,
  schema: auditSchema,
  module: "seo",
  dedupeKey: (c) => [c.workspaceId, c.siteId, c.auditId].join(":"),
  options: () => ({ expireInSeconds: 900 }),
  run: async (carga, contexto) => {
    await runAuditJob(carga, contexto);
  },
});

/** Envía un informe ya planificado. La lógica de idempotencia vive en `deliverReport`. */
export const informeEnviarJob = defineJob({
  queue: QUEUE_NAMES.informeEnviar,
  schema: z.object({ workspaceId, deliveryId: z.string().trim().min(1) }).strict(),
  options: () => ({ expireInSeconds: 300, retryLimit: DELIVERY_MAX_ATTEMPTS - 1, retryDelay: 120 }),
  dedupeKey: (carga) => carga.deliveryId,
  run: async (carga, { db, getData, transport, logger }) => {
    await deliverReport(
      {
        db,
        keyring: () => Keyring.fromEnv(),
        crmdev: { db, getData, transport, logger },
        resend: { db, getData, transport, logger },
        publicOrigin: new URL(getEnv().BETTER_AUTH_URL).origin,
        marca: async (espacio) => resolveBranding(db, getData(espacio), espacio),
        resumen: (entrada) => generarResumenDeInforme({ db, getData, logger }, entrada),
        logger,
      },
      carga,
    );
  },
});

export const JOBS: readonly JobDefinition[] = [
  comprobacionJob,
  comprobarWebJob,
  syncFuenteJob,
  comprobarEtiquetasJob,
  auditarGtmJob,
  evaluarAlertasJob,
  seoPosicionesJob,
  seoCompetidoresJob,
  seoBacklinksJob,
  seoGeoJob,
  cruxJob,
  tiposCambioJob,
  seoSearchConsoleJob,
  seoAuditoriaLanzarJob,
  seoAuditoriaSondearJob,
  informeEnviarJob,
  uptimeJob,
  cwvUrlsJob,
] as readonly JobDefinition[];

export type JobOutcome = "procesado" | "carga-invalida" | "modulo-apagado";

/**
 * Procesa un trabajo ya sacado de la cola. La carga se valida con Zod; con el módulo apagado el
 * trabajo se descarta y se registra sin ninguna petición saliente. Un error inesperado se registra
 * y se relanza para que pg-boss reintente.
 */
export async function processJob(definicion: JobDefinition, datos: unknown, contexto: JobContext, jobId?: string): Promise<JobOutcome> {
  const base = { cola: definicion.queue, trabajoId: jobId };
  const carga = definicion.schema.safeParse(datos);
  if (!carga.success) {
    contexto.logger.error(
      { ...base, evento: "trabajo.carga_invalida", campos: carga.error.issues.map((i) => i.path.join(".") || "(raíz)") },
      "Trabajo descartado: la carga no es válida",
    );
    return "carga-invalida";
  }
  const espacio = carga.data.workspaceId;
  try {
    const modulo = typeof definicion.module === "function" ? definicion.module(carga.data, contexto) : definicion.module;
    if (modulo) {
      const activo = await isModuleActive(contexto.db, { workspaceId: espacio, siteId: carga.data.siteId, module: modulo });
      if (!activo) {
        await definicion.onDiscard?.(carga.data, contexto, "modulo-apagado");
        return descartar(contexto, { ...base, espacio }, modulo);
      }
    }
    await definicion.run(carga.data, contexto);
    return "procesado";
  } catch (error) {
    if (error instanceof ModuleDisabledError) return descartar(contexto, { ...base, espacio }, error.module);
    contexto.logger.error({ ...base, evento: "trabajo.error", espacio, err: error }, "El trabajo ha fallado y se reintentará");
    throw error;
  }
}

function descartar(contexto: JobContext, datos: Record<string, unknown>, modulo: ModuleName): JobOutcome {
  contexto.logger.warn({ ...datos, evento: "trabajo.descartado", causa: "modulo-apagado", modulo }, "Trabajo descartado: el módulo está apagado");
  return "modulo-apagado";
}
