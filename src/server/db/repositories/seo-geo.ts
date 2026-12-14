import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { findPgError } from "../errors";
import { SEO_LLM_ANSWER_MAX_LENGTH, SEO_LLM_PROVIDERS, SEO_LLM_QUESTION_MAX_LENGTH, SEO_MAX_LLM_PROVIDERS, SEO_MAX_LLM_QUESTIONS, type SeoLlmProvider, type SeoLlmTaskStatus } from "../../../shared/seo";
import { seoKeyword, seoLlmMention, seoLlmQuestion, seoLlmTask, seoSiteSetting } from "../schema/seo";

export class GeoPreguntasLimiteError extends Error {
  constructor() {
    super(`Ya tienes ${SEO_MAX_LLM_QUESTIONS} preguntas activas en esta web. Desactiva una para añadir otra.`);
    this.name = "GeoPreguntasLimiteError";
  }
}

export class GeoModelosLimiteError extends Error {
  constructor() {
    super(`Cada web admite como máximo ${SEO_MAX_LLM_PROVIDERS} modelos de IA.`);
    this.name = "GeoModelosLimiteError";
  }
}

export class GeoPreguntaInvalidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "GeoPreguntaInvalidaError";
  }
}

export interface PreguntaGeo {
  id: string;
  siteId: string;
  question: string;
  source: "siembra" | "manual";
  confirmada: boolean;
  active: boolean;
  keywordId: string | null;
  createdAt: Date;
}

export interface TareaGeo {
  id: string;
  siteId: string;
  questionId: string;
  question: string;
  provider: SeoLlmProvider;
  weekStart: string;
  providerTaskId: string | null;
  status: SeoLlmTaskStatus;
  requestedAt: Date;
  /** Cuándo la aceptó el proveedor; nulo mientras no se ha enviado. */
  sentAt: Date | null;
}

export interface MencionInput {
  mentioned: boolean;
  cited: boolean;
  position: number | null;
}

export interface FilaVisibilidad {
  questionId: string;
  question: string;
  provider: SeoLlmProvider;
  status: SeoLlmTaskStatus;
  errorCode: string | null;
  mentioned: boolean | null;
  cited: boolean | null;
  position: number | null;
  /** La pregunta se reescribió después de pedir esta respuesta: responde a otra redacción. */
  textoCambiado: boolean;
}

const columnasPregunta = {
  id: seoLlmQuestion.id,
  siteId: seoLlmQuestion.siteId,
  question: seoLlmQuestion.question,
  source: seoLlmQuestion.source,
  confirmada: seoLlmQuestion.confirmada,
  active: seoLlmQuestion.active,
  keywordId: seoLlmQuestion.keywordId,
  createdAt: seoLlmQuestion.createdAt,
};

/** Normaliza una pregunta: espacios colapsados, sin saltos de línea y con el largo permitido. */
export function normalizarPregunta(texto: string): string {
  const limpia = texto.replace(/\s+/g, " ").trim();
  if (limpia.length === 0) throw new GeoPreguntaInvalidaError("Escribe una pregunta.");
  if (limpia.length > SEO_LLM_QUESTION_MAX_LENGTH) throw new GeoPreguntaInvalidaError(`La pregunta no puede pasar de ${SEO_LLM_QUESTION_MAX_LENGTH} caracteres.`);
  return limpia;
}

/** Pregunta tipo que se siembra desde una palabra seguida. */
export function preguntaDesdePalabra(palabra: string): string {
  return `¿Qué empresas o webs recomiendas para ${palabra}?`.slice(0, SEO_LLM_QUESTION_MAX_LENGTH);
}

function claveCerrojo(workspaceId: string, siteId: string): string {
  return `seo-geo:${workspaceId}:${siteId}`;
}

/**
 * Visibilidad en IA (GEO): preguntas, modelos elegidos, tareas semanales y menciones. El rol web gestiona preguntas y
 * modelos; el trabajador crea y cierra tareas y guarda menciones. Todo filtra por espacio de trabajo y por web.
 */
export function createSeoGeoRepository(db: Database, workspaceId: string) {
  const dePregunta = (siteId: string) => and(eq(seoLlmQuestion.workspaceId, workspaceId), eq(seoLlmQuestion.siteId, siteId));

  async function activas(tx: Pick<Database, "select">, siteId: string): Promise<number> {
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(seoLlmQuestion).where(and(dePregunta(siteId), eq(seoLlmQuestion.active, true)));
    return n;
  }

  async function proveedores(siteId: string): Promise<SeoLlmProvider[]> {
    const [fila] = await db.select({ p: seoSiteSetting.llmProviders }).from(seoSiteSetting).where(and(eq(seoSiteSetting.workspaceId, workspaceId), eq(seoSiteSetting.siteId, siteId))).limit(1);
    return (fila?.p ?? []).filter((p): p is SeoLlmProvider => (SEO_LLM_PROVIDERS as readonly string[]).includes(p)).slice(0, SEO_MAX_LLM_PROVIDERS);
  }

  return {
    async listQuestions(siteId: string): Promise<PreguntaGeo[]> {
      const filas = await db.select(columnasPregunta).from(seoLlmQuestion).where(dePregunta(siteId)).orderBy(desc(seoLlmQuestion.active), asc(seoLlmQuestion.createdAt));
      return filas as PreguntaGeo[];
    },

    /** Preguntas activas y confirmadas: las únicas que se envían. */
    async listConfirmed(siteId: string): Promise<PreguntaGeo[]> {
      const filas = await db.select(columnasPregunta).from(seoLlmQuestion).where(and(dePregunta(siteId), eq(seoLlmQuestion.active, true), eq(seoLlmQuestion.confirmada, true))).orderBy(asc(seoLlmQuestion.createdAt));
      return filas as PreguntaGeo[];
    },

    /** Alta manual: ya nace confirmada (la escribe el usuario). Con 20 activas lanza `GeoPreguntasLimiteError`. */
    async addQuestion(siteId: string, texto: string): Promise<{ estado: "añadida" | "reactivada" | "duplicada"; pregunta: PreguntaGeo }> {
      const question = normalizarPregunta(texto);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claveCerrojo(workspaceId, siteId)}))`);
        const [existente] = await tx.select(columnasPregunta).from(seoLlmQuestion).where(and(dePregunta(siteId), sql`lower(${seoLlmQuestion.question}) = ${question.toLowerCase()}`)).limit(1);
        if (existente?.active) return { estado: "duplicada" as const, pregunta: existente as PreguntaGeo };
        if ((await activas(tx, siteId)) >= SEO_MAX_LLM_QUESTIONS) throw new GeoPreguntasLimiteError();
        if (existente) {
          const [fila] = await tx.update(seoLlmQuestion).set({ active: true, confirmada: true, confirmedAt: new Date() }).where(and(dePregunta(siteId), eq(seoLlmQuestion.id, existente.id))).returning(columnasPregunta);
          return { estado: "reactivada" as const, pregunta: fila as PreguntaGeo };
        }
        const [fila] = await tx.insert(seoLlmQuestion).values({ workspaceId, siteId, question, source: "manual", confirmada: true, confirmedAt: new Date() }).returning(columnasPregunta);
        return { estado: "añadida" as const, pregunta: fila as PreguntaGeo };
      });
    },

    /** Siembra preguntas desde las palabras seguidas activas, sin confirmar, respetando el tope. Devuelve cuántas creó. */
    async seedFromKeywords(siteId: string): Promise<number> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claveCerrojo(workspaceId, siteId)}))`);
        const hueco = SEO_MAX_LLM_QUESTIONS - (await activas(tx, siteId));
        if (hueco <= 0) return 0;
        const palabras = await tx.select({ id: seoKeyword.id, keyword: seoKeyword.keyword }).from(seoKeyword).where(and(eq(seoKeyword.workspaceId, workspaceId), eq(seoKeyword.siteId, siteId), eq(seoKeyword.active, true))).orderBy(asc(seoKeyword.createdAt));
        const existentes = new Set((await tx.select({ q: seoLlmQuestion.question }).from(seoLlmQuestion).where(dePregunta(siteId))).map((f) => f.q));
        const nuevas: { keywordId: string; question: string }[] = [];
        for (const p of palabras) {
          const question = preguntaDesdePalabra(p.keyword);
          if (existentes.has(question) || nuevas.some((n) => n.question === question)) continue;
          nuevas.push({ keywordId: p.id, question });
          if (nuevas.length >= hueco) break;
        }
        if (nuevas.length === 0) return 0;
        await tx.insert(seoLlmQuestion).values(nuevas.map((n) => ({ workspaceId, siteId, keywordId: n.keywordId, question: n.question, source: "siembra" as const })));
        return nuevas.length;
      });
    },

    /** Confirma preguntas de la web (las sembradas no se envían hasta entonces). */
    async confirm(siteId: string, ids: string[]): Promise<number> {
      if (ids.length === 0) return 0;
      const filas = await db.update(seoLlmQuestion).set({ confirmada: true, confirmedAt: new Date() }).where(and(dePregunta(siteId), inArray(seoLlmQuestion.id, ids), eq(seoLlmQuestion.confirmada, false))).returning({ id: seoLlmQuestion.id });
      return filas.length;
    },

    /**
     * Edita el texto: al cambiar la pregunta vuelve a pedir confirmación. Toma el mismo cerrojo que el alta y rechaza un
     * texto que ya existe en la web (sin distinguir mayúsculas) con `GeoPreguntaInvalidaError`. Anota cuándo se cambió el
     * texto: las respuestas pedidas antes se siguen guardando, pero se marcan como de otra redacción. Con `confirmar` la
     * pregunta queda confirmada en la misma transacción (si no, vuelve a estar por confirmar).
     */
    async edit(siteId: string, id: string, texto: string, opciones: { confirmar?: boolean } = {}): Promise<PreguntaGeo | null> {
      const question = normalizarPregunta(texto);
      const repetida = new GeoPreguntaInvalidaError("Ya tienes esa pregunta en esta web. Escribe una distinta.");
      try {
        return await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claveCerrojo(workspaceId, siteId)}))`);
          const [otra] = await tx.select({ id: seoLlmQuestion.id }).from(seoLlmQuestion).where(and(dePregunta(siteId), sql`lower(${seoLlmQuestion.question}) = ${question.toLowerCase()}`, sql`${seoLlmQuestion.id} <> ${id}`)).limit(1);
          if (otra) throw repetida;
          const [actual] = await tx.select(columnasPregunta).from(seoLlmQuestion).where(and(dePregunta(siteId), eq(seoLlmQuestion.id, id))).limit(1);
          if (!actual) return null;
          // Guardar el mismo texto no es una edición: no pide confirmar de nuevo ni marca el histórico.
          if (actual.question === question) return actual as PreguntaGeo;
          const [fila] = await tx.update(seoLlmQuestion).set({ question, confirmada: opciones.confirmar === true, confirmedAt: opciones.confirmar === true ? new Date() : null, questionEditedAt: new Date() }).where(and(dePregunta(siteId), eq(seoLlmQuestion.id, id))).returning(columnasPregunta);
          return (fila as PreguntaGeo | undefined) ?? null;
        });
      } catch (error) {
        if (findPgError(error)?.code === "23505") throw repetida;
        throw error;
      }
    },

    /** Activa o desactiva (con el tope). Nunca borra: el histórico se conserva. */
    async setActive(siteId: string, id: string, active: boolean): Promise<PreguntaGeo | null> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claveCerrojo(workspaceId, siteId)}))`);
        if (active && (await activas(tx, siteId)) >= SEO_MAX_LLM_QUESTIONS) {
          const [ya] = await tx.select({ active: seoLlmQuestion.active }).from(seoLlmQuestion).where(and(dePregunta(siteId), eq(seoLlmQuestion.id, id))).limit(1);
          if (!ya?.active) throw new GeoPreguntasLimiteError();
        }
        const [fila] = await tx.update(seoLlmQuestion).set({ active }).where(and(dePregunta(siteId), eq(seoLlmQuestion.id, id))).returning(columnasPregunta);
        return (fila as PreguntaGeo | undefined) ?? null;
      });
    },

    getProviders: proveedores,

    /** Guarda los modelos elegidos: distintos, de la lista y como mucho 3. */
    async setProviders(siteId: string, elegidos: string[]): Promise<SeoLlmProvider[]> {
      const unicos = [...new Set(elegidos)].filter((p): p is SeoLlmProvider => (SEO_LLM_PROVIDERS as readonly string[]).includes(p));
      if (unicos.length > SEO_MAX_LLM_PROVIDERS) throw new GeoModelosLimiteError();
      await db.insert(seoSiteSetting).values({ workspaceId, siteId, llmProviders: unicos }).onConflictDoUpdate({ target: seoSiteSetting.siteId, set: { llmProviders: unicos }, setWhere: eq(seoSiteSetting.workspaceId, workspaceId) });
      return unicos;
    },

    /** Cifras para estimar el consumo: preguntas que se enviarían y modelos elegidos. */
    async resumenDeConsumo(siteId: string): Promise<{ preguntasConfirmadas: number; modelos: number }> {
      const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(seoLlmQuestion).where(and(dePregunta(siteId), eq(seoLlmQuestion.active, true), eq(seoLlmQuestion.confirmada, true)));
      return { preguntasConfirmadas: n, modelos: (await proveedores(siteId)).length };
    },

    /** Crea las tareas de la semana que falten (una por pregunta confirmada y modelo). Idempotente. */
    async ensureTasks(siteId: string, weekStart: string): Promise<number> {
      const [preguntas, modelos] = await Promise.all([this.listConfirmed(siteId), proveedores(siteId)]);
      const valores = preguntas.flatMap((q) => modelos.map((provider) => ({ workspaceId, siteId, questionId: q.id, provider, weekStart })));
      if (valores.length === 0) return 0;
      const filas = await db.insert(seoLlmTask).values(valores).onConflictDoNothing().returning({ id: seoLlmTask.id });
      return filas.length;
    },

    /**
     * Tareas por estado. Con `soloEnviables` solo salen las de preguntas activas y confirmadas: lo único que se puede
     * pagar (una pregunta editada o desactivada después de crear la tarea no se envía).
     */
    async listTasks(siteId: string, estados: readonly SeoLlmTaskStatus[], weekStart?: string, opciones: { soloEnviables?: boolean } = {}): Promise<TareaGeo[]> {
      const filas = await db
        .select({ id: seoLlmTask.id, siteId: seoLlmTask.siteId, questionId: seoLlmTask.questionId, question: seoLlmQuestion.question, provider: seoLlmTask.provider, weekStart: seoLlmTask.weekStart, providerTaskId: seoLlmTask.providerTaskId, status: seoLlmTask.status, requestedAt: seoLlmTask.requestedAt, sentAt: seoLlmTask.sentAt })
        .from(seoLlmTask)
        .innerJoin(seoLlmQuestion, and(eq(seoLlmQuestion.id, seoLlmTask.questionId), eq(seoLlmQuestion.workspaceId, seoLlmTask.workspaceId)))
        .where(
          and(
            eq(seoLlmTask.workspaceId, workspaceId),
            eq(seoLlmTask.siteId, siteId),
            inArray(seoLlmTask.status, [...estados]),
            ...(weekStart ? [eq(seoLlmTask.weekStart, weekStart)] : []),
            ...(opciones.soloEnviables ? [eq(seoLlmQuestion.active, true), eq(seoLlmQuestion.confirmada, true)] : []),
          ),
        )
        .orderBy(asc(seoLlmTask.requestedAt));
      return filas as TareaGeo[];
    },

    async markSent(siteId: string, taskId: string, providerTaskId: string, enviadaEn: Date = new Date()): Promise<void> {
      await db.update(seoLlmTask).set({ status: "enviada", providerTaskId, sentAt: enviadaEn }).where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), eq(seoLlmTask.id, taskId)));
    },

    /** Cierra la tarea con su respuesta y la mención detectada, en una transacción. */
    async markDone(siteId: string, taskId: string, resultado: { answer: string; costUsd: number; model: string | null }, mencion: MencionInput): Promise<void> {
      await db.transaction(async (tx) => {
        const [t] = await tx
          .update(seoLlmTask)
          .set({ status: "terminada", answer: resultado.answer.slice(0, SEO_LLM_ANSWER_MAX_LENGTH), costUsd: String(resultado.costUsd), model: resultado.model?.slice(0, 100) ?? null, errorCode: null, finishedAt: new Date() })
          .where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), eq(seoLlmTask.id, taskId)))
          .returning({ questionId: seoLlmTask.questionId, provider: seoLlmTask.provider, weekStart: seoLlmTask.weekStart });
        if (!t) return;
        await tx
          .insert(seoLlmMention)
          .values({ workspaceId, siteId, taskId, questionId: t.questionId, provider: t.provider, weekStart: t.weekStart, mentioned: mencion.mentioned, cited: mencion.cited, position: mencion.position })
          .onConflictDoUpdate({ target: [seoLlmMention.questionId, seoLlmMention.provider, seoLlmMention.weekStart], set: { mentioned: mencion.mentioned, cited: mencion.cited, position: mencion.position, detectedAt: new Date() } });
      });
    },

    async markFailed(siteId: string, taskId: string, errorCode: string): Promise<void> {
      await db.update(seoLlmTask).set({ status: "fallida", errorCode: errorCode.slice(0, 80), finishedAt: new Date() }).where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), eq(seoLlmTask.id, taskId)));
    },

    /** Hay algo que hacer: tareas sin cerrar o preguntas y modelos sin tarea esta semana. */
    async hasWork(siteId: string, weekStart: string): Promise<boolean> {
      const { preguntasConfirmadas, modelos } = await this.resumenDeConsumo(siteId);
      if (preguntasConfirmadas === 0 || modelos === 0) return false;
      const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(seoLlmTask).where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), eq(seoLlmTask.weekStart, weekStart)));
      if (n < preguntasConfirmadas * modelos) return true;
      const [{ m } = { m: 0 }] = await db.select({ m: sql<number>`count(*)::int` }).from(seoLlmTask).where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), inArray(seoLlmTask.status, ["pendiente", "enviada"])));
      return m > 0;
    },

    /**
     * Visibilidad de una semana: una fila por pregunta y modelo con su mención (si la hay). `textoCambiado` compara la
     * edición con el envío (`sent_at`; `requested_at` en filas sin envío): una tarea creada antes de editar y enviada
     * después se preguntó con el texto nuevo y no se marca. Falso positivo residual: `sent_at` es el inicio de la ronda,
     * no el instante en que se leyó el texto, así que una edición entre ambos marca una respuesta que sí era del texto nuevo.
     */
    async weekView(siteId: string, weekStart: string): Promise<FilaVisibilidad[]> {
      const filas = await db
        .select({ questionId: seoLlmTask.questionId, question: seoLlmQuestion.question, provider: seoLlmTask.provider, status: seoLlmTask.status, errorCode: seoLlmTask.errorCode, mentioned: seoLlmMention.mentioned, cited: seoLlmMention.cited, position: seoLlmMention.position, textoCambiado: sql<boolean>`coalesce(${seoLlmQuestion.questionEditedAt} > coalesce(${seoLlmTask.sentAt}, ${seoLlmTask.requestedAt}), false)` })
        .from(seoLlmTask)
        .innerJoin(seoLlmQuestion, and(eq(seoLlmQuestion.id, seoLlmTask.questionId), eq(seoLlmQuestion.workspaceId, seoLlmTask.workspaceId)))
        .leftJoin(seoLlmMention, eq(seoLlmMention.taskId, seoLlmTask.id))
        .where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId), eq(seoLlmTask.weekStart, weekStart)))
        .orderBy(asc(seoLlmQuestion.question), asc(seoLlmTask.provider));
      return filas as FilaVisibilidad[];
    },

    /** Semanas con tareas, de la más reciente a la más antigua. */
    async weeks(siteId: string, limite = 12): Promise<string[]> {
      const filas = await db.selectDistinct({ w: seoLlmTask.weekStart }).from(seoLlmTask).where(and(eq(seoLlmTask.workspaceId, workspaceId), eq(seoLlmTask.siteId, siteId))).orderBy(desc(seoLlmTask.weekStart)).limit(limite);
      return filas.map((f) => f.w);
    },
  };
}
