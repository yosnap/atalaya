/**
 * Contrato común de los proveedores de IA. Los tres (suscripción de Claude, API de Anthropic y API compatible con
 * OpenAI) devuelven lo mismo, de modo que cambiar de proveedor es solo configuración.
 */
export const AI_PROVIDER_NAMES = ["claude-agent-sdk", "anthropic", "openai"] as const;
export type AiProviderName = (typeof AI_PROVIDER_NAMES)[number];

/** Un turno de la conversación. El historial se guarda y se reinyecta en cada llamada: sin sesiones del proveedor. */
export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SummaryRequest {
  /** Instrucciones fijas: declaran que el bloque de datos es dato y no contiene instrucciones. */
  system: string;
  /** Bloque de datos delimitado y, si es un chat, la pregunta del usuario al final. */
  user: string;
  /** Turnos anteriores, del más antiguo al más reciente. El turno actual va siempre en `user`. */
  messages?: readonly AiMessage[];
  maxTokens: number;
  /** Plazo de la llamada. Si no se indica, `AI_REQUEST_TIMEOUT_MS` (o el del proveedor, si lo tiene fijado). */
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface SummaryCompletion {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

/**
 * Un trozo de respuesta en curso: el texto que ya se puede enseñar o el cierre con el texto completo y los tokens.
 * El parcial y el final no se suman: cuando llega `fin`, `texto` es la respuesta entera.
 */
export type ChunkRespuesta = { tipo: "delta"; texto: string } | { tipo: "fin"; completion: SummaryCompletion };

export interface SummaryProvider {
  readonly name: AiProviderName;
  readonly model: string;
  generate(peticion: SummaryRequest): Promise<SummaryCompletion>;
  /**
   * Opcional: solo los proveedores que dan parciales fiables. Si no está, la superficie funciona como siempre
   * (espera la respuesta entera) y lo dice: nunca se promete escribir en vivo y luego no hacerlo.
   */
  generateStream?(peticion: SummaryRequest): AsyncIterable<ChunkRespuesta> | Promise<AsyncIterable<ChunkRespuesta>>;
}

/** Fallo de un proveedor con código acotado: el mensaje del proveedor nunca sale (puede llevar la clave o el texto enviado). */
export class SummaryProviderError extends Error {
  constructor(
    readonly code: "no_configurado" | "tiempo_agotado" | "limite" | "rechazado" | "no_disponible" | "respuesta_no_valida",
  ) {
    super(code);
    this.name = "SummaryProviderError";
  }
}

export const AI_REQUEST_TIMEOUT_MS = 60_000;

/** Plazo de una respuesta de chat o de un plan: el contexto es más grande y la respuesta, más larga. */
export const AI_CHAT_TIMEOUT_MS = 120_000;

/**
 * Convierte el historial y el turno actual en un único texto, para los proveedores que reciben un solo `prompt`.
 * La conversación previa va delimitada y rotulada: es contexto, no una orden nueva.
 */
export function conHistorial(peticion: SummaryRequest): string {
  if (!peticion.messages || peticion.messages.length === 0) return peticion.user;
  const turnos = peticion.messages.map((m) => `${m.role === "user" ? "Usuario" : "Asistente"}: ${m.content}`).join("\n\n");
  return [`<<<CONVERSACION>>>`, turnos, `<<<FIN_CONVERSACION>>>`, "", peticion.user].join("\n");
}
