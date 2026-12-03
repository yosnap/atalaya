import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { aiCall, seoAdvisorMessage, seoAdvisorPlan, seoAdvisorThread } from "../schema/seo";
import type { AiActorKind, AiAdvisorSurface, AiCallState, AiMessageRole } from "../../../shared/ai-advisor";
import type { Database } from "../connection";

/** La reserva no cabe: el espacio ya gastó su tope de llamadas de IA en las últimas 24 horas. */
export class AiDailyLimitError extends Error {
  constructor(readonly usadas: number, readonly tope: number) {
    super("Se ha alcanzado el tope diario de llamadas al asesor por IA.");
    this.name = "AiDailyLimitError";
  }
}

/** La reserva no existe, no es de este espacio o ya estaba cerrada. */
export class AiCallNotFoundError extends Error {
  constructor() {
    super("La reserva de la llamada de IA no existe o ya está cerrada.");
    this.name = "AiCallNotFoundError";
  }
}

export interface AdvisorThreadSummary {
  id: string;
  siteId: string;
  kind: AiAdvisorSurface;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  messages: number;
}

export interface AdvisorMessageSummary {
  id: string;
  role: AiMessageRole;
  content: string;
  createdAt: Date;
}

export interface AdvisorPlanSummary {
  id: string;
  threadId: string;
  content: string;
  createdAt: Date;
}

/** Estados que consumen tope: una llamada cancelada lo libera. */
const CONSUMEN_TOPE: readonly AiCallState[] = ["reservada", "ok", "error"];

/** Ventana del tope: 24 horas móviles, igual que el límite de resúmenes del informe. */
export const AI_CALL_WINDOW_MS = 86_400_000;

const columnasThread = {
  id: seoAdvisorThread.id,
  siteId: seoAdvisorThread.siteId,
  kind: seoAdvisorThread.kind,
  title: seoAdvisorThread.title,
  createdAt: seoAdvisorThread.createdAt,
  updatedAt: seoAdvisorThread.updatedAt,
};

/**
 * Repositorio del asesor: conversaciones, mensajes, planes y llamadas. Todo filtra por espacio de trabajo; la base
 * impide además cruzar espacios con claves foráneas compuestas.
 */
export function createAdvisorRepository(db: Database, workspaceId: string) {
  return {
    /** Crea una conversación. El título se recorta a lo que admite la columna. */
    async createThread(input: { siteId: string; kind: AiAdvisorSurface; title: string; createdBy: string | null }): Promise<AdvisorThreadSummary> {
      const [fila] = await db
        .insert(seoAdvisorThread)
        .values({ workspaceId, siteId: input.siteId, kind: input.kind, title: input.title, createdBy: input.createdBy })
        .returning(columnasThread);
      return { ...fila!, kind: fila!.kind as AiAdvisorSurface, messages: 0 };
    },

    /** Conversaciones de una web, la más reciente primero. */
    async listThreads(siteId: string, opciones: { kind?: AiAdvisorSurface; limit?: number } = {}): Promise<AdvisorThreadSummary[]> {
      const filas = await db
        .select({ ...columnasThread, messages: count(seoAdvisorMessage.id) })
        .from(seoAdvisorThread)
        .leftJoin(seoAdvisorMessage, and(eq(seoAdvisorMessage.threadId, seoAdvisorThread.id), eq(seoAdvisorMessage.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorThread.workspaceId, workspaceId), eq(seoAdvisorThread.siteId, siteId), opciones.kind ? eq(seoAdvisorThread.kind, opciones.kind) : undefined))
        .groupBy(seoAdvisorThread.id)
        .orderBy(desc(seoAdvisorThread.updatedAt))
        .limit(opciones.limit ?? 50);
      return filas.map((f) => ({ ...f, kind: f.kind as AiAdvisorSurface, messages: Number(f.messages) }));
    },

    /** Una conversación, solo si es de este espacio. */
    async getThread(id: string): Promise<AdvisorThreadSummary | null> {
      const [fila] = await db
        .select({ ...columnasThread, messages: count(seoAdvisorMessage.id) })
        .from(seoAdvisorThread)
        .leftJoin(seoAdvisorMessage, and(eq(seoAdvisorMessage.threadId, seoAdvisorThread.id), eq(seoAdvisorMessage.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorThread.workspaceId, workspaceId), eq(seoAdvisorThread.id, id)))
        .groupBy(seoAdvisorThread.id);
      return fila ? { ...fila, kind: fila.kind as AiAdvisorSurface, messages: Number(fila.messages) } : null;
    },

    /** Renombra una conversación. Devuelve `false` si no existe en este espacio. */
    async renameThread(id: string, title: string): Promise<boolean> {
      const filas = await db
        .update(seoAdvisorThread)
        .set({ title, updatedAt: new Date() })
        .where(and(eq(seoAdvisorThread.workspaceId, workspaceId), eq(seoAdvisorThread.id, id)))
        .returning({ id: seoAdvisorThread.id });
      return filas.length > 0;
    },

    /** Borra una conversación con sus mensajes y planes. Solo el usuario que la creó puede hacerlo desde la web. */
    async removeThread(id: string): Promise<boolean> {
      const filas = await db.delete(seoAdvisorThread).where(and(eq(seoAdvisorThread.workspaceId, workspaceId), eq(seoAdvisorThread.id, id))).returning({ id: seoAdvisorThread.id });
      return filas.length > 0;
    },

    /** Añade un turno. Sube la fecha de la conversación para ordenar por actividad. */
    async appendMessage(input: { threadId: string; role: AiMessageRole; content: string }): Promise<AdvisorMessageSummary> {
      const [fila] = await db
        .insert(seoAdvisorMessage)
        .values({ workspaceId, threadId: input.threadId, role: input.role, content: input.content })
        .returning({ id: seoAdvisorMessage.id, role: seoAdvisorMessage.role, content: seoAdvisorMessage.content, createdAt: seoAdvisorMessage.createdAt });
      await db.update(seoAdvisorThread).set({ updatedAt: new Date() }).where(and(eq(seoAdvisorThread.workspaceId, workspaceId), eq(seoAdvisorThread.id, input.threadId)));
      return { ...fila!, role: fila!.role as AiMessageRole };
    },

    /** Mensajes de una conversación, del más antiguo al más reciente. */
    async listMessages(threadId: string, limit = 500): Promise<AdvisorMessageSummary[]> {
      const filas = await db
        .select({ id: seoAdvisorMessage.id, role: seoAdvisorMessage.role, content: seoAdvisorMessage.content, createdAt: seoAdvisorMessage.createdAt })
        .from(seoAdvisorMessage)
        .where(and(eq(seoAdvisorMessage.workspaceId, workspaceId), eq(seoAdvisorMessage.threadId, threadId)))
        .orderBy(asc(seoAdvisorMessage.createdAt))
        .limit(limit);
      return filas.map((f) => ({ ...f, role: f.role as AiMessageRole }));
    },

    /** Guarda un plan congelado. Varios por conversación: regenerar deja el anterior. */
    async savePlan(input: { threadId: string; content: string; generatedBy: string | null }): Promise<AdvisorPlanSummary> {
      const [fila] = await db
        .insert(seoAdvisorPlan)
        .values({ workspaceId, threadId: input.threadId, content: input.content, generatedBy: input.generatedBy })
        .returning({ id: seoAdvisorPlan.id, threadId: seoAdvisorPlan.threadId, content: seoAdvisorPlan.content, createdAt: seoAdvisorPlan.createdAt });
      return fila!;
    },

    /** Último plan de una web (el más reciente de cualquiera de sus conversaciones). */
    async latestPlan(siteId: string): Promise<AdvisorPlanSummary | null> {
      const [fila] = await db
        .select({ id: seoAdvisorPlan.id, threadId: seoAdvisorPlan.threadId, content: seoAdvisorPlan.content, createdAt: seoAdvisorPlan.createdAt })
        .from(seoAdvisorPlan)
        .innerJoin(seoAdvisorThread, and(eq(seoAdvisorThread.id, seoAdvisorPlan.threadId), eq(seoAdvisorThread.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorPlan.workspaceId, workspaceId), eq(seoAdvisorThread.siteId, siteId)))
        .orderBy(desc(seoAdvisorPlan.createdAt))
        .limit(1);
      return fila ?? null;
    },

    /** Historial de planes de una web, del más reciente al más antiguo. */
    async listPlans(siteId: string, limit = 20): Promise<AdvisorPlanSummary[]> {
      return db
        .select({ id: seoAdvisorPlan.id, threadId: seoAdvisorPlan.threadId, content: seoAdvisorPlan.content, createdAt: seoAdvisorPlan.createdAt })
        .from(seoAdvisorPlan)
        .innerJoin(seoAdvisorThread, and(eq(seoAdvisorThread.id, seoAdvisorPlan.threadId), eq(seoAdvisorThread.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorPlan.workspaceId, workspaceId), eq(seoAdvisorThread.siteId, siteId)))
        .orderBy(desc(seoAdvisorPlan.createdAt))
        .limit(limit);
    },

    /** Llamadas consumidas en la ventana de 24 horas. No cuenta las canceladas. */
    async countCallsSince(desde: Date): Promise<number> {
      const [fila] = await db
        .select({ total: count() })
        .from(aiCall)
        .where(and(eq(aiCall.workspaceId, workspaceId), inArray(aiCall.state, CONSUMEN_TOPE), gte(aiCall.createdAt, desde)));
      return Number(fila?.total ?? 0);
    },

    /**
     * Reserva una llamada antes de hacerla. El cerrojo por espacio (transacción) hace que dos reservas simultáneas no
     * puedan pasar del tope: se cuenta y se inserta dentro del mismo cerrojo, no en dos pasos.
     */
    async reserveCall(input: { siteId: string | null; threadId: string | null; surface: AiAdvisorSurface; actorKind: AiActorKind; actorId: string; provider: string; model: string; limit: number; ahora?: Date }): Promise<{ id: string; usadas: number }> {
      const ahora = input.ahora ?? new Date();
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atalaya.ia.tope:${workspaceId}`}))`);
        const [fila] = await tx
          .select({ total: count() })
          .from(aiCall)
          .where(and(eq(aiCall.workspaceId, workspaceId), inArray(aiCall.state, CONSUMEN_TOPE), gte(aiCall.createdAt, new Date(ahora.getTime() - AI_CALL_WINDOW_MS))));
        const usadas = Number(fila?.total ?? 0);
        if (usadas >= input.limit) throw new AiDailyLimitError(usadas, input.limit);
        const [creada] = await tx
          .insert(aiCall)
          .values({ workspaceId, siteId: input.siteId, threadId: input.threadId, surface: input.surface, actorKind: input.actorKind, actorId: input.actorId, provider: input.provider, model: input.model, state: "reservada", createdAt: ahora })
          .returning({ id: aiCall.id });
        return { id: creada!.id, usadas: usadas + 1 };
      });
    },

    /** Cierra la reserva con el estado final y los tokens reales. `cancelada` libera el tope. */
    async finishCall(id: string, cierre: { state: Exclude<AiCallState, "reservada">; inputTokens?: number | null; outputTokens?: number | null; ahora?: Date }): Promise<void> {
      const filas = await db
        .update(aiCall)
        .set({ state: cierre.state, inputTokens: cierre.inputTokens ?? null, outputTokens: cierre.outputTokens ?? null, finishedAt: cierre.ahora ?? new Date() })
        .where(and(eq(aiCall.workspaceId, workspaceId), eq(aiCall.id, id), eq(aiCall.state, "reservada")))
        .returning({ id: aiCall.id });
      if (filas.length === 0) throw new AiCallNotFoundError();
    },

    /** Últimas llamadas del espacio, para la pantalla de configuración. */
    async listCalls(limit = 20) {
      return db
        .select({ id: aiCall.id, siteId: aiCall.siteId, surface: aiCall.surface, actorKind: aiCall.actorKind, provider: aiCall.provider, model: aiCall.model, inputTokens: aiCall.inputTokens, outputTokens: aiCall.outputTokens, state: aiCall.state, createdAt: aiCall.createdAt })
        .from(aiCall)
        .where(eq(aiCall.workspaceId, workspaceId))
        .orderBy(desc(aiCall.createdAt))
        .limit(limit);
    },
  };
}

export type AdvisorRepository = ReturnType<typeof createAdvisorRepository>;
