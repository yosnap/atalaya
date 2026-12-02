import { claimPendingSyncRequests, listWorkspacesWithStaleSyncJobs, type SyncRequestSummary } from "../db";
import { isTaskSource, type TaskSource } from "../../shared/connection-sources";
import { addDays, dayInZone, splitRange, type SyncSourcePayload } from "../../shared/sync-schema";
import type { TaskPayload } from "../../shared/tag-check";
import type { JobContext } from "../worker/jobs";

/** Encola un trabajo de lectura ya validado. Lo aporta el trabajador (pg-boss); aquí solo se llama. */
export type SyncEnqueuePayload = SyncSourcePayload | (TaskPayload & { source: TaskSource });
export type EnqueueSync = (carga: SyncEnqueuePayload, opciones?: { startAfter?: number }) => Promise<unknown>;

/** Un bloque sin atender por más de esto (pendiente) o sin terminar (en curso) se vuelve a encolar. */
export const STALE_AFTER_SECONDS = 40 * 60;

/** Zona de respaldo cuando la web no tiene ninguna conexión con base de día de la fuente. */
const ZONA_POR_DEFECTO = "Europe/Madrid";

/**
 * Rango de una solicitud: el indicado o, sin él, el último día completo en la zona de la web (la base de
 * día de su conexión con la fuente) o, si no la tiene, en Europe/Madrid.
 */
function rangeOf(solicitud: SyncRequestSummary, ahora: Date, dayBasis: string | null): { from: string; to: string } {
  if (solicitud.rangeFrom && solicitud.rangeTo) return { from: solicitud.rangeFrom, to: solicitud.rangeTo };
  const ayer = addDays(dayInZone(ahora, dayBasis ?? `web:${ZONA_POR_DEFECTO}`), -1);
  return { from: solicitud.rangeFrom ?? ayer, to: solicitud.rangeTo ?? solicitud.rangeFrom ?? ayer };
}

/**
 * Atiende una solicitud de la web: crea un registro por bloque (relleno en bloques de 5 días, demanda
 * en uno) y encola cada uno. Si algo falla antes de crear los registros, la solicitud vuelve a la cola.
 */
async function attendRequest(solicitud: SyncRequestSummary, contexto: JobContext, enqueue: EnqueueSync, ahora: Date): Promise<number> {
  const data = contexto.getData(solicitud.workspaceId);
  let registros;
  try {
    const conexion = (await data.connections.list(solicitud.siteId)).find((c) => c.source === solicitud.source);
    const { from, to } = rangeOf(solicitud, ahora, conexion?.dayBasis ?? null);
    const bloques = solicitud.kind === "relleno" ? splitRange(from, to) : [{ from, to }];
    // Todos los bloques en una sola transacción: si falla uno no queda ninguno y liberar la solicitud no duplica nada.
    registros = await data.syncJobs.createMany(
      bloques.map((bloque) => ({
        siteId: solicitud.siteId,
        source: solicitud.source as SyncSourcePayload["source"],
        kind: solicitud.kind === "relleno" ? ("relleno" as const) : ("diaria" as const),
        rangeFrom: bloque.from,
        rangeTo: bloque.to,
      })),
    );
  } catch (error) {
    await data.syncRequests.release(solicitud.id).catch((liberar: unknown) => {
      contexto.logger.warn(
        { evento: "sync.liberar_fallido", espacio: solicitud.workspaceId, siteId: solicitud.siteId, fuente: solicitud.source, solicitudId: solicitud.id, err: liberar },
        "No se pudo devolver la solicitud a la cola",
      );
    });
    throw error;
  }
  // Desde aquí los registros existen: si encolar falla, la recogida de pendientes los retoma.
  for (const registro of registros) await enqueue(payloadOf(registro));
  return registros.length;
}

export function payloadOf(registro: { workspaceId: string; siteId: string; source: string; kind: SyncSourcePayload["kind"]; rangeFrom: string | null; rangeTo: string | null; id: string }): SyncEnqueuePayload {
  // Las tareas (comprobador de etiquetas, auditoría de GTM) no tienen rango ni lector: solo web y registro.
  if (isTaskSource(registro.source)) return { workspaceId: registro.workspaceId, siteId: registro.siteId, source: registro.source, syncJobId: registro.id };
  return {
    workspaceId: registro.workspaceId,
    siteId: registro.siteId,
    source: registro.source as SyncSourcePayload["source"],
    kind: registro.kind,
    rangeFrom: registro.rangeFrom!,
    rangeTo: registro.rangeTo!,
    syncJobId: registro.id,
  };
}

/** Vuelve a encolar los bloques que quedaron sin atender (reinicio del trabajador, cola perdida). */
export async function requeueStaleBlocks(contexto: JobContext, enqueue: EnqueueSync, olderThanSeconds = STALE_AFTER_SECONDS): Promise<number> {
  let total = 0;
  for (const espacio of await listWorkspacesWithStaleSyncJobs(contexto.db, olderThanSeconds)) {
    for (const registro of await contexto.getData(espacio).syncJobs.listStale(olderThanSeconds)) {
      if (!registro.rangeFrom || !registro.rangeTo) continue;
      await enqueue(payloadOf(registro));
      total += 1;
    }
  }
  return total;
}

export interface CollectResult {
  solicitudes: number;
  fallidas: number;
  bloques: number;
  reencolados: number;
}

/**
 * Trabajo `recoger-solicitudes` (cada minuto): recoge las solicitudes que la web insertó en `sync_request`,
 * las convierte en trabajos de lectura y retoma los bloques pendientes. Cada solicitud falla por separado.
 */
export async function collectSyncRequests(contexto: JobContext, enqueue: EnqueueSync, ahora = new Date()): Promise<CollectResult> {
  const { logger } = contexto;
  const solicitudes = await claimPendingSyncRequests(contexto.db);
  const resultado: CollectResult = { solicitudes: solicitudes.length, fallidas: 0, bloques: 0, reencolados: 0 };
  for (const solicitud of solicitudes) {
    try {
      resultado.bloques += await attendRequest(solicitud, contexto, enqueue, ahora);
    } catch (error) {
      resultado.fallidas += 1;
      logger.error(
        { evento: "sync.solicitud_fallida", espacio: solicitud.workspaceId, siteId: solicitud.siteId, fuente: solicitud.source, tipo: solicitud.kind, solicitudId: solicitud.id, err: error },
        "No se pudo atender una solicitud de lectura",
      );
    }
  }
  try {
    resultado.reencolados = await requeueStaleBlocks(contexto, enqueue);
  } catch (error) {
    logger.error({ evento: "sync.reencolado_fallido", err: error }, "No se pudieron retomar los bloques pendientes");
  }
  if (solicitudes.length > 0 || resultado.reencolados > 0) logger.info({ evento: "sync.recogida", ...resultado }, "Solicitudes de lectura recogidas");
  return resultado;
}
