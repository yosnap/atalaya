import { and, asc, count, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { aiCall, seoAdvisorAttachment, seoAdvisorMessage, seoAdvisorPlan, seoAdvisorThread } from "../schema/seo";
import { topeDiarioPorPersona, type AiActorKind, type AiAdvisorSurface, type AiCallState, type AiMessageRole } from "../../../shared/ai-advisor";
import type { Database } from "../connection";
import { findPgError } from "../errors";
import { AiDailyLimitError, AiGeneracionEnCursoError } from "../../seo/advisor-errors";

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
  /** Fijada por el usuario: va primero en la barra, sin tocar la fecha de actividad. */
  fijado: boolean;
  /** Quién abrió la conversación (`null` si la abrió una clave de API): los hilos son de su autor para quien no es gestor. */
  createdBy: string | null;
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

export interface AdvisorAttachmentSummary {
  id: string;
  filename: string;
  extension: string;
  sizeBytes: number;
  /** Texto extraído, ya validado y truncado. */
  content: string;
  truncated: boolean;
  createdAt: Date;
  threadId: string | null;
  messageId: string | null;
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
  fijado: seoAdvisorThread.fijado,
  createdAt: seoAdvisorThread.createdAt,
  updatedAt: seoAdvisorThread.updatedAt,
  createdBy: seoAdvisorThread.createdBy,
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
        .orderBy(desc(seoAdvisorThread.fijado), desc(seoAdvisorThread.updatedAt))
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

    /** Fija o suelta una conversación. No toca la fecha de actividad: fijar no es actividad. */
    async setFijado(id: string, fijado: boolean): Promise<boolean> {
      const filas = await db
        .update(seoAdvisorThread)
        .set({ fijado })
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
    /** Un plan por su id, solo si la web y el espacio son los de esta sesión. */
    async getPlan(siteId: string, planId: string): Promise<AdvisorPlanSummary | null> {
      const [fila] = await db
        .select({ id: seoAdvisorPlan.id, threadId: seoAdvisorPlan.threadId, content: seoAdvisorPlan.content, createdAt: seoAdvisorPlan.createdAt })
        .from(seoAdvisorPlan)
        .innerJoin(seoAdvisorThread, and(eq(seoAdvisorThread.id, seoAdvisorPlan.threadId), eq(seoAdvisorThread.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorPlan.workspaceId, workspaceId), eq(seoAdvisorThread.siteId, siteId), eq(seoAdvisorPlan.id, planId)));
      return fila ?? null;
    },

    async listPlans(siteId: string, limit = 20): Promise<AdvisorPlanSummary[]> {
      return db
        .select({ id: seoAdvisorPlan.id, threadId: seoAdvisorPlan.threadId, content: seoAdvisorPlan.content, createdAt: seoAdvisorPlan.createdAt })
        .from(seoAdvisorPlan)
        .innerJoin(seoAdvisorThread, and(eq(seoAdvisorThread.id, seoAdvisorPlan.threadId), eq(seoAdvisorThread.workspaceId, workspaceId)))
        .where(and(eq(seoAdvisorPlan.workspaceId, workspaceId), eq(seoAdvisorThread.siteId, siteId)))
        .orderBy(desc(seoAdvisorPlan.createdAt))
        .limit(limit);
    },

    /** Guarda un adjunto subido, todavía sin ligar a conversación (`threadId` y `messageId` a null). */
    async saveAttachment(input: { siteId: string; filename: string; extension: string; sizeBytes: number; content: string; truncated: boolean }): Promise<AdvisorAttachmentSummary> {
      const [fila] = await db
        .insert(seoAdvisorAttachment)
        .values({ workspaceId, siteId: input.siteId, filename: input.filename, extension: input.extension, sizeBytes: input.sizeBytes, content: input.content, truncated: input.truncated })
        .returning({ id: seoAdvisorAttachment.id, filename: seoAdvisorAttachment.filename, extension: seoAdvisorAttachment.extension, sizeBytes: seoAdvisorAttachment.sizeBytes, content: seoAdvisorAttachment.content, truncated: seoAdvisorAttachment.truncated, createdAt: seoAdvisorAttachment.createdAt, threadId: seoAdvisorAttachment.threadId, messageId: seoAdvisorAttachment.messageId });
      return fila!;
    },

    /** Adjuntos subidos desde una fecha: el tope diario de 20 por espacio (D3). */
    async countAttachmentsSince(desde: Date): Promise<number> {
      const [fila] = await db
        .select({ total: count() })
        .from(seoAdvisorAttachment)
        .where(and(eq(seoAdvisorAttachment.workspaceId, workspaceId), gte(seoAdvisorAttachment.createdAt, desde)));
      return Number(fila?.total ?? 0);
    },

    /** Borra adjuntos pendientes (sin ligar) anteriores a una fecha: los que se subieron y no se enviaron. */
    async deletePendingAttachmentsOlderThan(desde: Date): Promise<number> {
      const borrados = await db
        .delete(seoAdvisorAttachment)
        .where(and(eq(seoAdvisorAttachment.workspaceId, workspaceId), lt(seoAdvisorAttachment.createdAt, desde), isNull(seoAdvisorAttachment.threadId)))
        .returning({ id: seoAdvisorAttachment.id });
      return borrados.length;
    },

    /** Adjuntos pendientes de este espacio y de esta web, por su id: los que el mensaje va a ligar. */
    async listPendingAttachments(ids: readonly string[], siteId: string): Promise<AdvisorAttachmentSummary[]> {
      if (ids.length === 0) return [];
      return db
        .select({ id: seoAdvisorAttachment.id, filename: seoAdvisorAttachment.filename, extension: seoAdvisorAttachment.extension, sizeBytes: seoAdvisorAttachment.sizeBytes, content: seoAdvisorAttachment.content, truncated: seoAdvisorAttachment.truncated, createdAt: seoAdvisorAttachment.createdAt, threadId: seoAdvisorAttachment.threadId, messageId: seoAdvisorAttachment.messageId })
        .from(seoAdvisorAttachment)
        .where(and(eq(seoAdvisorAttachment.workspaceId, workspaceId), eq(seoAdvisorAttachment.siteId, siteId), inArray(seoAdvisorAttachment.id, [...ids]), isNull(seoAdvisorAttachment.threadId)));
    },

    /** Liga adjuntos a la conversación y al mensaje que los lleva. Solo pendientes: uno no se reenvía dos veces. */
    async bindAttachments(ids: readonly string[], threadId: string, messageId: string): Promise<number> {
      if (ids.length === 0) return 0;
      const ligados = await db
        .update(seoAdvisorAttachment)
        .set({ threadId, messageId })
        .where(and(eq(seoAdvisorAttachment.workspaceId, workspaceId), inArray(seoAdvisorAttachment.id, [...ids]), isNull(seoAdvisorAttachment.threadId)))
        .returning({ id: seoAdvisorAttachment.id });
      return ligados.length;
    },

    /** Adjuntos de una conversación, del más antiguo al más reciente: se pintan junto a su mensaje. */
    async listAttachmentsByThread(threadId: string): Promise<AdvisorAttachmentSummary[]> {
      return db
        .select({ id: seoAdvisorAttachment.id, filename: seoAdvisorAttachment.filename, extension: seoAdvisorAttachment.extension, sizeBytes: seoAdvisorAttachment.sizeBytes, content: seoAdvisorAttachment.content, truncated: seoAdvisorAttachment.truncated, createdAt: seoAdvisorAttachment.createdAt, threadId: seoAdvisorAttachment.threadId, messageId: seoAdvisorAttachment.messageId })
        .from(seoAdvisorAttachment)
        .where(and(eq(seoAdvisorAttachment.workspaceId, workspaceId), eq(seoAdvisorAttachment.threadId, threadId)))
        .orderBy(asc(seoAdvisorAttachment.createdAt));
    },

    /**
     * Llamadas consumidas en la ventana de 24 horas. No cuenta las canceladas. Con `actorId` cuenta solo las de
     * esa persona: el tope por persona (D5) necesita saber cuánto ha gastado cada uno.
     */
    async countCallsSince(desde: Date, actorId?: string): Promise<number> {
      const [fila] = await db
        .select({ total: count() })
        .from(aiCall)
        .where(and(eq(aiCall.workspaceId, workspaceId), inArray(aiCall.state, CONSUMEN_TOPE), gte(aiCall.createdAt, desde), actorId ? eq(aiCall.actorId, actorId) : undefined));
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
        const desde = new Date(ahora.getTime() - AI_CALL_WINDOW_MS);
        const condicion = and(eq(aiCall.workspaceId, workspaceId), inArray(aiCall.state, CONSUMEN_TOPE), gte(aiCall.createdAt, desde));
        const [fila] = await tx.select({ total: count() }).from(aiCall).where(condicion);
        const usadas = Number(fila?.total ?? 0);
        if (usadas >= input.limit) throw new AiDailyLimitError(usadas, input.limit);
        // Tope por persona (D5): la cota de cada uno es la mitad del tope del espacio, con mínimo 1.
        if (input.actorKind === "usuario") {
          const topePersona = topeDiarioPorPersona(input.limit);
          const [persona] = await tx.select({ total: count() }).from(aiCall).where(and(condicion, eq(aiCall.actorId, input.actorId)));
          const propias = Number(persona?.total ?? 0);
          if (propias >= topePersona) throw new AiDailyLimitError(propias, topePersona, true);
        }
        let creada: { id: string } | undefined;
        try {
          [creada] = await tx
            .insert(aiCall)
            .values({ workspaceId, siteId: input.siteId, threadId: input.threadId, surface: input.surface, actorKind: input.actorKind, actorId: input.actorId, provider: input.provider, model: input.model, state: "reservada", createdAt: ahora })
            .returning({ id: aiCall.id });
        } catch (error) {
          // R10: índice único parcial de la generación viva por conversación. La segunda no gasta tope.
          if (findPgError(error)?.constraint === "ai_call_thread_reservada_uq") throw new AiGeneracionEnCursoError();
          throw error;
        }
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
