import type { PgBoss } from "pg-boss";
import { isTaskSource } from "../../shared/connection-sources";
import { collectSyncRequests, type EnqueueSync } from "../sync/collect";
import { runDailyReads } from "../sync/daily";
import { syncSchedules } from "../sync/schedule";
import { z } from "zod";
import { JOBS, auditarGtmJob, comprobarEtiquetasJob, evaluarAlertasJob, processJob, syncFuenteJob, type JobContext, type JobDefinition } from "./jobs";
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

const cargaDiaria = z.object({ workspaceId: z.string().trim().min(1) }).strict();

/** Registra un manejador por cola. Cada trabajo del lote se procesa por separado. */
export async function registerWorkers(boss: PgBoss, base: JobContext): Promise<void> {
  const contexto: JobContext = { ...base, enqueueEvaluation: base.enqueueEvaluation ?? ((carga) => enqueueJob(boss, evaluarAlertasJob, carga)) };
  for (const definicion of JOBS) {
    await boss.work(definicion.queue, { batchSize: 1 }, async (trabajos) => {
      for (const trabajo of trabajos) await processJob(definicion, trabajo.data, contexto, trabajo.id);
    });
    contexto.logger.info({ cola: definicion.queue }, "Cola registrada en el trabajador");
  }
  const encolar: EnqueueSync = (carga, opciones) => {
    if (!isTaskSource(carga.source)) return enqueueJob(boss, syncFuenteJob, carga, opciones);
    const { workspaceId, siteId, syncJobId } = carga as { workspaceId: string; siteId: string; syncJobId: string };
    return enqueueJob(boss, carga.source === "etiquetas" ? comprobarEtiquetasJob : auditarGtmJob, { workspaceId, siteId, syncJobId }, opciones);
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
  await syncSchedules(boss, contexto.db, contexto.logger);
  // Cada minuto; `key` evita duplicar el horario al reiniciar.
  await boss.schedule(QUEUE_NAMES.recogerSolicitudes, "* * * * *", {}, { key: "recoger-solicitudes" });
}
