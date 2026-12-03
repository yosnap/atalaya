/**
 * Contrato común de los proveedores de resumen por IA. Los tres (suscripción de Claude, API de Anthropic y API
 * compatible con OpenAI) devuelven lo mismo, de modo que cambiar de proveedor es solo configuración.
 */
export const AI_PROVIDER_NAMES = ["claude-agent-sdk", "anthropic", "openai"] as const;
export type AiProviderName = (typeof AI_PROVIDER_NAMES)[number];

export interface SummaryRequest {
  /** Instrucciones fijas: declaran que el bloque de datos es dato y no contiene instrucciones. */
  system: string;
  /** Bloque de datos delimitado. */
  user: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface SummaryCompletion {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface SummaryProvider {
  readonly name: AiProviderName;
  readonly model: string;
  generate(peticion: SummaryRequest): Promise<SummaryCompletion>;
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
