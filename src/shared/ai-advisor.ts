import { z } from "zod";

/** Constantes y esquemas del asesor SEO con IA, compartidos por servidor, interfaz y pruebas. */

/** Las dos superficies sobre el mismo motor. Se apagan por separado desde la configuración del espacio. */
export const AI_ADVISOR_SURFACES = ["chat", "plan"] as const;
export type AiAdvisorSurface = (typeof AI_ADVISOR_SURFACES)[number];

/** Estados de una llamada al proveedor: la reserva es el contador; `cancelada` no consume tope. */
export const AI_CALL_STATES = ["reservada", "ok", "error", "cancelada"] as const;
export type AiCallState = (typeof AI_CALL_STATES)[number];

/** Quién gasta: una persona del panel o una clave de API. */
export const AI_ACTOR_KINDS = ["usuario", "clave"] as const;
export type AiActorKind = (typeof AI_ACTOR_KINDS)[number];

export const AI_MESSAGE_ROLES = ["user", "assistant"] as const;
export type AiMessageRole = (typeof AI_MESSAGE_ROLES)[number];

/** Llamadas por espacio en las últimas 24 horas. Es la red de seguridad del gasto. */
export const AI_ADVISOR_DAILY_LIMIT_DEFAULT = 50;
export const AI_ADVISOR_DAILY_LIMIT_MAX = 1_000;

/**
 * Cota por persona dentro del tope del espacio (D5): la mitad, con mínimo 1. Nadie gasta en solitario todo el
tope del día; el espacio sigue mandando cuando la suma de todos lo supera.
 */
export const topeDiarioPorPersona = (topeEspacio: number): number => Math.max(1, Math.ceil(topeEspacio / 2));

export const AI_ADVISOR_TITLE_MAX = 120;
export const AI_ADVISOR_CONTENT_MAX = 20_000;
/** Tope de mensajes por conversación: más allá, la más antigua se descarta del contexto. */
export const AI_ADVISOR_MESSAGES_MAX = 200;

export const aiAdvisorThreadSchema = z.object({
  siteId: z.uuid(),
  kind: z.enum(AI_ADVISOR_SURFACES),
  title: z.string().trim().min(1, "Escribe un título").max(AI_ADVISOR_TITLE_MAX, `Como máximo ${AI_ADVISOR_TITLE_MAX} caracteres`).optional(),
});

export const aiAdvisorMessageSchema = z.object({
  threadId: z.uuid(),
  content: z.string().trim().min(1, "Escribe una pregunta").max(AI_ADVISOR_CONTENT_MAX, `Como máximo ${AI_ADVISOR_CONTENT_MAX} caracteres`),
});
