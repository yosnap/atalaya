import { and, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { CLAIM_RECOVERY_MS, PENDING_TTL_MS, type PendingState, type WriteAction, type WriteActorKind, type WritePlatform } from "../../../shared/writes";
import type { Database } from "../connection";
import { auditLog, pendingAction } from "../schema/writes";

/** El cambio no existe en este espacio, ya se aplicó o ha caducado. */
export class PendingActionNotFoundError extends Error {
  constructor() {
    super("El cambio no existe, ya se aplicó o ha caducado.");
    this.name = "PendingActionNotFoundError";
  }
}

/** El estado de la plataforma cambió desde el preview: hay que volver a previsualizar. */
export class SnapshotChangedError extends Error {
  constructor() {
    super("La plataforma ha cambiado desde que se previsualizó este cambio. Vuelve a revisarlo antes de aplicarlo.");
    this.name = "SnapshotChangedError";
  }
}

/** La cuenta o la credencial del preview ya no es la misma: no se aplica con otra. */
export class AccountChangedError extends Error {
  constructor() {
    super("La cuenta o la credencial con la que se previsualizó ya no es la misma. Vuelve a previsualizar el cambio.");
    this.name = "AccountChangedError";
  }
}

export interface PendingActionSnapshot {
  id: string;
  siteId: string;
  adAccountId: string | null;
  providerAccountId: string | null;
  connectionId: string | null;
  platform: WritePlatform;
  action: WriteAction;
  target: string;
  payload: Record<string, unknown>;
  snapshotHash: string;
  state: PendingState;
  attempts: number;
  claimedAt: Date | null;
  expiresAt: Date;
  usedAt: Date | null;
  usedBy: string | null;
  createdBy: string | null;
  createdAt: Date;
}

const COLUMNAS = {
  id: pendingAction.id,
  siteId: pendingAction.siteId,
  adAccountId: pendingAction.adAccountId,
  providerAccountId: pendingAction.providerAccountId,
  connectionId: pendingAction.connectionId,
  platform: pendingAction.platform,
  action: pendingAction.action,
  target: pendingAction.target,
  payload: pendingAction.payload,
  snapshotHash: pendingAction.snapshotHash,
  state: pendingAction.state,
  attempts: pendingAction.attempts,
  claimedAt: pendingAction.claimedAt,
  expiresAt: pendingAction.expiresAt,
  usedAt: pendingAction.usedAt,
  usedBy: pendingAction.usedBy,
  createdBy: pendingAction.createdBy,
  createdAt: pendingAction.createdAt,
};

const tipado = (fila: Record<string, unknown> | undefined): PendingActionSnapshot | null =>
  fila ? ({ ...fila, platform: fila.platform as WritePlatform, action: fila.action as WriteAction, state: fila.state as PendingState } as PendingActionSnapshot) : null;

/** Estados que ya no admiten un apply. */
const CERRADOS: readonly PendingState[] = ["aplicada", "fallida", "dudosa"];

export function createWritesRepository(db: Database, workspaceId: string) {
  return {
    /** Guarda un cambio previsualizado (estado `pendiente`) con su huella y su caducidad. */
    async createPending(input: {
      siteId: string;
      adAccountId: string | null;
      providerAccountId: string | null;
      connectionId: string | null;
      platform: WritePlatform;
      action: WriteAction;
      target: string;
      payload: Record<string, unknown>;
      snapshotHash: string;
      createdBy: string | null;
      ahora?: Date;
      ttlMs?: number;
    }): Promise<PendingActionSnapshot> {
      const ahora = input.ahora ?? new Date();
      const [fila] = await db
        .insert(pendingAction)
        .values({
          workspaceId,
          siteId: input.siteId,
          adAccountId: input.adAccountId,
          providerAccountId: input.providerAccountId,
          connectionId: input.connectionId,
          platform: input.platform,
          action: input.action,
          target: input.target,
          payload: input.payload,
          snapshotHash: input.snapshotHash,
          state: "pendiente",
          expiresAt: new Date(ahora.getTime() + (input.ttlMs ?? PENDING_TTL_MS)),
          createdBy: input.createdBy,
          createdAt: ahora,
        })
        .returning(COLUMNAS);
      return tipado(fila)!;
    },

    /** Cambios pendientes de una web, con los caducados ya calculados (nunca se guarda `caducada`). */
    async listPending(siteId: string, ahora: Date = new Date()): Promise<(PendingActionSnapshot & { caducada: boolean })[]> {
      const filas = await db
        .select(COLUMNAS)
        .from(pendingAction)
        .where(and(eq(pendingAction.workspaceId, workspaceId), eq(pendingAction.siteId, siteId), eq(pendingAction.state, "pendiente")))
        .orderBy(desc(pendingAction.createdAt))
        .limit(50);
      return filas.map((f) => ({ ...(tipado(f) as PendingActionSnapshot), caducada: f.expiresAt.getTime() <= ahora.getTime() }));
    },

    async get(id: string): Promise<PendingActionSnapshot | null> {
      const [fila] = await db.select(COLUMNAS).from(pendingAction).where(and(eq(pendingAction.workspaceId, workspaceId), eq(pendingAction.id, id)));
      return tipado(fila);
    },

    /**
     * Reclama el cambio para aplicarlo: pasa a `aplicando` **antes** de llamar a la plataforma, con el intento
     * contado. Si no hay fila, es que ya se aplicó, está en curso o ha caducado. Una toma abandonada (más de
     * `CLAIM_RECOVERY_MS`) se puede recuperar: el llamador debe verificar el estado real antes de reintentar.
     */
    async claim(id: string, actorId: string, ahora: Date = new Date()): Promise<PendingActionSnapshot> {
      const [fila] = await db
        .update(pendingAction)
        .set({ state: "aplicando", claimedAt: ahora, attempts: sql`${pendingAction.attempts} + 1`, usedAt: ahora, usedBy: actorId })
        .where(
          and(
            eq(pendingAction.workspaceId, workspaceId),
            eq(pendingAction.id, id),
            gt(pendingAction.expiresAt, ahora),
            or(
              eq(pendingAction.state, "pendiente"),
              // Toma abandonada: se puede retomar (siempre verificando antes).
              and(eq(pendingAction.state, "aplicando"), lt(pendingAction.claimedAt, new Date(ahora.getTime() - CLAIM_RECOVERY_MS))),
            ),
          ),
        )
        .returning(COLUMNAS);
      if (!fila) throw new PendingActionNotFoundError();
      return tipado(fila)!;
    },

    /** Cierra el cambio con su estado final. Solo desde `aplicando`: una fila ya cerrada no se toca. */
    async finish(id: string, cierre: { state: Exclude<PendingState, "pendiente" | "aplicando">; ahora?: Date }): Promise<boolean> {
      const filas = await db
        .update(pendingAction)
        .set({ state: cierre.state, claimedAt: null })
        .where(and(eq(pendingAction.workspaceId, workspaceId), eq(pendingAction.id, id), eq(pendingAction.state, "aplicando")))
        .returning({ id: pendingAction.id });
      return filas.length > 0;
    },

    /** Tomas abandonadas que pueden retomarse: sirve al trabajo de limpieza y a la pantalla. */
    async listStaleClaims(ahora: Date = new Date()): Promise<PendingActionSnapshot[]> {
      const filas = await db
        .select(COLUMNAS)
        .from(pendingAction)
        .where(and(eq(pendingAction.workspaceId, workspaceId), eq(pendingAction.state, "aplicando"), lt(pendingAction.claimedAt, new Date(ahora.getTime() - CLAIM_RECOVERY_MS))));
      return filas.map((f) => tipado(f) as PendingActionSnapshot);
    },

    /** Cambios cerrados de una web, para la pantalla y las pruebas. */
    async listClosed(siteId: string, limit = 20): Promise<PendingActionSnapshot[]> {
      const filas = await db
        .select(COLUMNAS)
        .from(pendingAction)
        .where(and(eq(pendingAction.workspaceId, workspaceId), eq(pendingAction.siteId, siteId), inArray(pendingAction.state, CERRADOS)))
        .orderBy(desc(pendingAction.createdAt))
        .limit(limit);
      return filas.map((f) => tipado(f) as PendingActionSnapshot);
    },

    /** Cuántos cambios se han previsualizado en el último minuto: límite propio, separado del de lectura. */
    async countRecentPreviews(ahora: Date = new Date()): Promise<number> {
      const [fila] = await db
        .select({ total: sql<number>`count(*)` })
        .from(pendingAction)
        .where(and(eq(pendingAction.workspaceId, workspaceId), gt(pendingAction.createdAt, new Date(ahora.getTime() - 60_000))));
      return Number(fila?.total ?? 0);
    },

    /**
     * Apunta lo ocurrido en la auditoría. `before` y `after` son el cambio pedido; `detail` lleva lo observado al
     * releer la plataforma. Nunca se modifica ni se borra.
     */
    async appendAudit(input: {
      siteId: string;
      adAccountId: string | null;
      platform: WritePlatform;
      action: WriteAction;
      target: string;
      before: Record<string, unknown>;
      after: Record<string, unknown>;
      actorKind: WriteActorKind;
      actorId: string;
      result: "ok" | "error" | "dudosa";
      detail?: Record<string, unknown>;
      pendingActionId: string | null;
    }): Promise<void> {
      await db.insert(auditLog).values({
        workspaceId,
        siteId: input.siteId,
        adAccountId: input.adAccountId,
        platform: input.platform,
        action: input.action,
        target: input.target,
        before: input.before,
        after: input.after,
        actorKind: input.actorKind,
        actorId: input.actorId,
        result: input.result,
        detail: input.detail ?? {},
        pendingActionId: input.pendingActionId,
      });
    },

    /** Auditoría de una web, lo más reciente primero. */
    async listAudit(siteId: string, limit = 50) {
      return db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.workspaceId, workspaceId), eq(auditLog.siteId, siteId)))
        .orderBy(desc(auditLog.createdAt))
        .limit(limit);
    },
  };
}

export type WritesRepository = ReturnType<typeof createWritesRepository>;

/** Para el servicio: un cambio cerrado no se puede volver a aplicar nunca. */
export const estaCerrado = (estado: PendingState): boolean => CERRADOS.includes(estado);

/** Toma sin cerrar: `aplicando` con un `claimedAt` reciente. */
export const estaEnCurso = (fila: PendingActionSnapshot, ahora: Date = new Date()): boolean =>
  fila.state === "aplicando" && fila.claimedAt !== null && ahora.getTime() - fila.claimedAt.getTime() < CLAIM_RECOVERY_MS;

/** Sin usar en la base, pero útil al leer: un `pendiente` caducado no se aplica. */
export const estaCaducado = (fila: PendingActionSnapshot, ahora: Date = new Date()): boolean => fila.expiresAt.getTime() <= ahora.getTime();
