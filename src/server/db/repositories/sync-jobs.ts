import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  SYNC_JOB_KINDS,
  connectionSourceSchema,
  type SyncJobKind,
  type SyncJobStatus,
} from "../../../shared/connection-sources";
import { isoDay } from "../../../shared/sync-schema";
import { crearDepurador } from "../../redact";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { syncJob } from "../schema/analytics";

export interface SyncJobSummary {
  id: string;
  workspaceId: string;
  siteId: string;
  source: string;
  kind: SyncJobKind;
  rangeFrom: string | null;
  rangeTo: string | null;
  status: SyncJobStatus;
  attempts: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  rowsWritten: number;
  errorCode: string | null;
  errorDetail: string | null;
  createdAt: Date;
}

const columnas = {
  id: syncJob.id,
  workspaceId: syncJob.workspaceId,
  siteId: syncJob.siteId,
  source: syncJob.source,
  kind: syncJob.kind,
  rangeFrom: syncJob.rangeFrom,
  rangeTo: syncJob.rangeTo,
  status: syncJob.status,
  attempts: syncJob.attempts,
  startedAt: syncJob.startedAt,
  finishedAt: syncJob.finishedAt,
  rowsWritten: syncJob.rowsWritten,
  errorCode: syncJob.errorCode,
  errorDetail: syncJob.errorDetail,
  createdAt: syncJob.createdAt,
};

const entrada = z.strictObject({
  siteId: z.uuid(),
  source: connectionSourceSchema,
  kind: z.enum(SYNC_JOB_KINDS),
  rangeFrom: isoDay,
  rangeTo: isoDay,
});

const MAX_DETALLE = 500;
const depurar = crearDepurador([]);

/** Detalle de error apto para guardar: sin credenciales ni saltos de línea y de longitud acotada. */
export function redactErrorDetail(detalle: string): string {
  return String(depurar(detalle)).replace(/\s+/g, " ").slice(0, MAX_DETALLE);
}

export function createSyncJobsRepository(db: Database, workspaceId: string) {
  const scope = (id: string) => and(eq(syncJob.workspaceId, workspaceId), eq(syncJob.id, id));

  return {
    async create(input: z.input<typeof entrada>): Promise<SyncJobSummary> {
      const valido = entrada.parse(input);
      try {
        const [fila] = await db.insert(syncJob).values({ workspaceId, ...valido }).returning(columnas);
        return fila as SyncJobSummary;
      } catch (error) {
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },

    async get(id: string): Promise<SyncJobSummary | undefined> {
      const [fila] = await db.select(columnas).from(syncJob).where(scope(id));
      return fila as SyncJobSummary | undefined;
    },

    async list(filtro: { siteId?: string; source?: string; limit?: number } = {}): Promise<SyncJobSummary[]> {
      const filas = await db
        .select(columnas)
        .from(syncJob)
        .where(
          and(
            eq(syncJob.workspaceId, workspaceId),
            filtro.siteId ? eq(syncJob.siteId, filtro.siteId) : undefined,
            filtro.source ? eq(syncJob.source, filtro.source) : undefined,
          ),
        )
        .orderBy(desc(syncJob.createdAt), asc(syncJob.id))
        .limit(filtro.limit ?? 100);
      return filas as SyncJobSummary[];
    },

    /** Marca el intento en curso y cuenta el intento. Un trabajo ya completado no se reabre. */
    async markStarted(id: string): Promise<SyncJobSummary | undefined> {
      const [fila] = await db
        .update(syncJob)
        .set({ status: "en_curso", attempts: sql`${syncJob.attempts} + 1`, startedAt: new Date(), finishedAt: null, errorCode: null, errorDetail: null })
        .where(and(scope(id), inArray(syncJob.status, ["pendiente", "en_curso", "error"])))
        .returning(columnas);
      return fila as SyncJobSummary | undefined;
    },

    async markCompleted(id: string, rowsWritten: number): Promise<void> {
      await db.update(syncJob).set({ status: "completado", finishedAt: new Date(), rowsWritten, errorCode: null, errorDetail: null }).where(scope(id));
    },

    async markFailed(id: string, errorCode: string, detalle: string): Promise<void> {
      await db
        .update(syncJob)
        .set({ status: "error", finishedAt: new Date(), errorCode, errorDetail: redactErrorDetail(detalle) })
        .where(scope(id));
    },

    /**
     * Bloques que nadie está procesando: pendientes desde hace `olderThanSeconds` o en curso desde antes de
     * caducar su trabajo. Sirven para retomar tras un reinicio; reencolarlos es seguro porque la lectura es idempotente.
     */
    async listStale(olderThanSeconds: number, limit = 100): Promise<SyncJobSummary[]> {
      const limite = new Date(Date.now() - olderThanSeconds * 1000);
      const filas = await db
        .select(columnas)
        .from(syncJob)
        .where(
          and(
            eq(syncJob.workspaceId, workspaceId),
            or(
              and(eq(syncJob.status, "pendiente"), lt(syncJob.createdAt, limite)),
              and(eq(syncJob.status, "en_curso"), lt(syncJob.startedAt, limite)),
            ),
          ),
        )
        .orderBy(asc(syncJob.rangeFrom), asc(syncJob.createdAt))
        .limit(limit);
      return filas as SyncJobSummary[];
    },
  };
}

/** Espacios con bloques sin atender, para que el trabajador los recorra por espacio. */
export async function listWorkspacesWithStaleSyncJobs(db: Database, olderThanSeconds: number): Promise<string[]> {
  const limite = new Date(Date.now() - olderThanSeconds * 1000);
  const filas = await db
    .selectDistinct({ workspaceId: syncJob.workspaceId })
    .from(syncJob)
    .where(or(and(eq(syncJob.status, "pendiente"), lt(syncJob.createdAt, limite)), and(eq(syncJob.status, "en_curso"), lt(syncJob.startedAt, limite))));
  return filas.map((f) => f.workspaceId);
}
