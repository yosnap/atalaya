import { sql } from "drizzle-orm";
import {
  ApiDisabledError,
  AuthExpiredError,
  DailyBudgetExhaustedError,
  DayBasisChangedError,
  NotFoundError,
  type SourceReader,
} from "../connectors/source-reader";
import { ModuleDisabledError } from "../connectors/connector";
import { FeatureDisabledError } from "../seo/feature-disabled";
import type { SyncJobSummary } from "../db";
import { daysInRange, type SyncSourcePayload } from "../../shared/sync-schema";
import type { JobContext } from "../worker/jobs";
import { isReaderActive } from "./reader-gate";

/** Espera máxima por el bloqueo de una web y fuente; si vence, el trabajo falla y pg-boss lo reintenta. */
const ESPERA_BLOQUEO = "60s";

class SyncAbortedError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SyncAbortedError";
  }
}

/**
 * Ejecuta `fn` con un bloqueo consultivo de Postgres por espacio, web y fuente: dos trabajos de la misma
 * web y fuente nunca leen ni escriben a la vez, aunque vengan de procesos distintos. Es la exclusión que pide
 * el plan cuando las políticas de cola de pg-boss no bastan (ver el informe del tramo).
 */
export async function withSourceLock<T>(db: JobContext["db"], clave: string, fn: () => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('lock_timeout', ${ESPERA_BLOQUEO}, true)`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${clave}, 0))`);
    return fn();
  });
}

/** Deja constancia en el registro del trabajo cuando se descarta antes de ejecutarse. */
export async function markSyncDiscarded(carga: SyncSourcePayload, { getData }: JobContext, causa: string): Promise<void> {
  await getData(carga.workspaceId).syncJobs.markFailed(carga.syncJobId, `descartado_${causa.replace(/-/g, "_")}`, "El módulo de la fuente estaba apagado al empezar.");
}

/**
 * Lectura de una fuente de una web. Idempotente (completar dos veces deja lo mismo), reanudable (cada
 * bloque es un registro de `sync_job`) y aislada: un fallo se anota en esa fuente y no afecta a las demás.
 * Un error de autorización o de recurso no se reintenta; los demás relanzan para que pg-boss reintente.
 */
export async function runSourceSync(carga: SyncSourcePayload, contexto: JobContext): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "sync.fuente", espacio: carga.workspaceId, siteId: carga.siteId, fuente: carga.source, tipo: carga.kind, desde: carga.rangeFrom, hasta: carga.rangeTo, syncJobId: carga.syncJobId };

  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== carga.source) {
    logger.warn({ ...base, causa: "registro-inexistente" }, "Lectura descartada: su registro de sincronización no existe en el espacio");
    return;
  }
  if (registro.status === "completado") {
    logger.info({ ...base, causa: "ya-completado" }, "Lectura omitida: el bloque ya se completó");
    return;
  }

  const lector = contexto.readers?.get(carga.source) as SourceReader<unknown> | undefined;
  const conexion = (await data.connections.list(carga.siteId)).find((c) => c.source === carga.source);
  if (!lector || !conexion) {
    const codigo = lector ? "conexion_inexistente" : "sin_lector";
    await data.syncJobs.markFailed(carga.syncJobId, codigo, "No hay conexión o lector para esta fuente.");
    logger.warn({ ...base, codigo }, "Lectura descartada: la fuente no se puede leer");
    return;
  }

  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${carga.source}`, async () => {
      const iniciado = await data.syncJobs.markStarted(carga.syncJobId);
      if (!iniciado) return; // otro intento lo completó mientras esperábamos el bloqueo
      let escritas = 0;
      for (const dia of daysInRange(registro.rangeFrom ?? carga.rangeFrom, registro.rangeTo ?? carga.rangeTo)) {
        await comprobarPuerta(contexto, carga, lector, conexion.id); // doble cerrojo: antes de cada petición
        const filas = await lector.readDay({ workspaceId: carga.workspaceId, siteId: carga.siteId, connectionId: conexion.id }, dia);
        const resultado = await data.metrics.replaceDay({ siteId: carga.siteId, module: lector.module, source: carga.source, date: dia, sharedWith: lector.sharedWith }, filas);
        escritas += resultado.written;
      }
      await data.syncJobs.markCompleted(carga.syncJobId, escritas);
      await data.connections.recordReadResult(conexion.id, { ok: true });
      logger.info({ ...base, filas: escritas }, "Lectura completada");
    });
    await requestEvaluation(contexto, carga, base);
  } catch (error) {
    await registrarFallo(error, carga, contexto, conexion.id, base);
    // Un fallo que no se reintenta (zona horaria cambiada, credencial caducada) también puede disparar alertas.
    // Con el módulo apagado no hay nada que evaluar: no se encola.
    const moduloApagado = error instanceof ModuleDisabledError || (error instanceof SyncAbortedError && error.code === "modulo_apagado");
    if (!moduloApagado) await requestEvaluation(contexto, carga, base);
  }
}

/** Pide evaluar las alertas de la web. Es secundario: si no se puede encolar, la lectura no falla por ello. */
async function requestEvaluation(contexto: JobContext, carga: SyncSourcePayload, base: Record<string, unknown>): Promise<void> {
  if (!contexto.enqueueEvaluation) return;
  try {
    await contexto.enqueueEvaluation({ workspaceId: carga.workspaceId, siteId: carga.siteId, trigger: carga.syncJobId });
  } catch (error) {
    contexto.logger.warn({ ...base, evento: "alertas.encolado_fallido", err: error }, "No se pudo encolar la evaluación de alertas");
  }
}

/** La conexión, su cuenta y el módulo deben seguir activos; si no, la lectura se corta sin salir a la red. */
async function comprobarPuerta(contexto: JobContext, carga: SyncSourcePayload, lector: SourceReader<unknown>, connectionId: string): Promise<void> {
  const data = contexto.getData(carga.workspaceId);
  if (!(await isReaderActive(contexto.db, { workspaceId: carga.workspaceId, siteId: carga.siteId }, lector))) {
    throw new SyncAbortedError("modulo_apagado");
  }
  const conexion = await data.connections.get(connectionId);
  if (!conexion || conexion.status !== "active") throw new SyncAbortedError("conexion_desconectada");
  if (conexion.providerAccountId) {
    const cuenta = await data.providerAccounts.get(conexion.providerAccountId);
    if (!cuenta || !cuenta.enabled || cuenta.status !== "activa") throw new SyncAbortedError("cuenta_desconectada");
  }
}

/**
 * Deja constancia del fallo de una tarea o lectura en su registro `sync_job` (y en la conexión, si la hay).
 * Los errores que reintentar no arregla se registran y se cierran; el resto se relanza para que pg-boss reintente.
 */
export async function registrarFallo(error: unknown, carga: Pick<SyncSourcePayload, "workspaceId" | "syncJobId">, contexto: JobContext, connectionId: string | undefined, base: Record<string, unknown>): Promise<void> {
  const data = contexto.getData(carga.workspaceId);
  const { logger } = contexto;
  const abortado = error instanceof SyncAbortedError ? error : error instanceof ModuleDisabledError ? new SyncAbortedError("modulo_apagado") : undefined;
  if (error instanceof FeatureDisabledError) {
    await data.syncJobs.markFailed(carga.syncJobId, "descartado_funcion_apagada", "La función está apagada para esta web: la lectura se descarta sin reintento.");
    logger.warn({ ...base, causa: "funcion_apagada", feature: error.feature }, "Lectura descartada: función apagada");
    return;
  }
  if (abortado) {
    await data.syncJobs.markFailed(carga.syncJobId, abortado.code, "La lectura se cortó porque la fuente se desconectó o su módulo se apagó.");
    logger.warn({ ...base, causa: abortado.code }, "Lectura cortada antes de la siguiente petición");
    return;
  }
  const codigo = error instanceof AuthExpiredError || error instanceof NotFoundError || error instanceof ApiDisabledError || error instanceof DayBasisChangedError || error instanceof DailyBudgetExhaustedError ? error.code : error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "error_lectura";
  const esAuth = error instanceof AuthExpiredError;
  const mensaje = error instanceof Error ? error.message : "Fallo desconocido";
  await data.syncJobs.markFailed(carga.syncJobId, codigo, mensaje);
  if (connectionId) {
    await data.connections.recordReadResult(connectionId, { ok: false, errorCode: codigo, authFailure: esAuth }).catch((registro: unknown) => {
      // El motivo del fallo de lectura ya está en el registro del trabajo; aquí solo se deja constancia de que no se anotó en la conexión.
      logger.warn({ ...base, codigo, conexionId: connectionId, err: registro }, "No se pudo anotar el fallo de lectura en la conexión");
    });
  }
  if (esAuth || error instanceof NotFoundError || error instanceof ApiDisabledError || error instanceof DayBasisChangedError || error instanceof DailyBudgetExhaustedError) {
    // No se reintenta: repetir no arregla una credencial caducada ni un recurso que ya no existe.
    logger.error({ ...base, codigo, err: error }, "La lectura ha fallado y no se reintenta");
    return;
  }
  logger.error({ ...base, codigo, err: error }, "La lectura ha fallado y se reintentará");
  throw error;
}

export type { SyncJobSummary };
