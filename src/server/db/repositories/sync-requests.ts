import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { SYNC_REQUEST_KINDS, connectionSourceSchema, type SyncRequestKind } from "../../../shared/connection-sources";
import { dayRangeSchema } from "../../../shared/sync-schema";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { syncRequest } from "../schema/analytics";

export interface SyncRequestSummary {
  id: string;
  workspaceId: string;
  siteId: string;
  source: string;
  kind: SyncRequestKind;
  rangeFrom: string | null;
  rangeTo: string | null;
  requestedAt: Date;
  claimedAt: Date | null;
}

const columnas = {
  id: syncRequest.id,
  workspaceId: syncRequest.workspaceId,
  siteId: syncRequest.siteId,
  source: syncRequest.source,
  kind: syncRequest.kind,
  rangeFrom: syncRequest.rangeFrom,
  rangeTo: syncRequest.rangeTo,
  requestedAt: syncRequest.requestedAt,
  claimedAt: syncRequest.claimedAt,
};

const entrada = z.strictObject({
  siteId: z.uuid(),
  source: connectionSourceSchema,
  kind: z.enum(SYNC_REQUEST_KINDS),
  range: dayRangeSchema.optional(),
});

/** Tipos que recoge el trabajador; `reprogramar` lo atiende la programación. */
export const COLLECTABLE_REQUEST_KINDS = ["relleno", "demanda"] as const satisfies readonly SyncRequestKind[];

/** Lado de la web: solo inserta. Nada de aquí toca pg-boss. */
export function createSyncRequestsRepository(db: Database, workspaceId: string) {
  return {
    async create(input: z.input<typeof entrada>): Promise<SyncRequestSummary> {
      const valido = entrada.parse(input);
      try {
        const [fila] = await db
          .insert(syncRequest)
          .values({
            workspaceId,
            siteId: valido.siteId,
            source: valido.source,
            kind: valido.kind,
            rangeFrom: valido.range?.rangeFrom,
            rangeTo: valido.range?.rangeTo,
          })
          .returning(columnas);
        return fila as SyncRequestSummary;
      } catch (error) {
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },

    async listPending(): Promise<SyncRequestSummary[]> {
      const filas = await db
        .select(columnas)
        .from(syncRequest)
        .where(and(eq(syncRequest.workspaceId, workspaceId), isNull(syncRequest.claimedAt)))
        .orderBy(asc(syncRequest.requestedAt));
      return filas as SyncRequestSummary[];
    },

    /** Devuelve una solicitud ya marcada a la cola cuando no se pudo atender. */
    async release(id: string): Promise<void> {
      await db
        .update(syncRequest)
        .set({ claimedAt: null })
        .where(and(eq(syncRequest.workspaceId, workspaceId), eq(syncRequest.id, id)));
    },
  };
}

/**
 * Lado del trabajador, entre espacios por diseño: recoge y marca las solicitudes pendientes con
 * `for update skip locked`, de modo que dos recogidas simultáneas no toman la misma. Cada solicitud
 * devuelta lleva su espacio y se atiende ya con `forWorkspace`.
 */
export async function claimPendingSyncRequests(db: Database, limit = 50): Promise<SyncRequestSummary[]> {
  return db.transaction(async (tx) => {
    const pendientes = await tx
      .select({ id: syncRequest.id })
      .from(syncRequest)
      .where(and(isNull(syncRequest.claimedAt), inArray(syncRequest.kind, [...COLLECTABLE_REQUEST_KINDS])))
      .orderBy(asc(syncRequest.requestedAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (pendientes.length === 0) return [];
    const filas = await tx
      .update(syncRequest)
      .set({ claimedAt: new Date() })
      .where(
        inArray(
          syncRequest.id,
          pendientes.map((p) => p.id),
        ),
      )
      .returning(columnas);
    return (filas as SyncRequestSummary[]).sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime());
  });
}

/**
 * Marca como atendidas las solicitudes `reprogramar`: la hora ya está guardada en los ajustes del espacio
 * y el trabajador reconcilia los horarios con ella. Devuelve cuántas marcó.
 */
export async function claimRescheduleRequests(db: Database): Promise<number> {
  const filas = await db
    .update(syncRequest)
    .set({ claimedAt: new Date() })
    .where(and(isNull(syncRequest.claimedAt), eq(syncRequest.kind, "reprogramar")))
    .returning({ id: syncRequest.id });
  return filas.length;
}
