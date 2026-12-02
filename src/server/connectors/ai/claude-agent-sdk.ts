import { AI_REQUEST_TIMEOUT_MS, SummaryProviderError, type SummaryProvider, type SummaryRequest } from "./provider";

/** Lo mínimo del SDK que se usa; permite sustituirlo en pruebas sin lanzar el binario de Claude Code. */
export type AgentSdkQuery = (entrada: { prompt: string; options: Record<string, unknown> }) => AsyncIterable<unknown>;

export interface ClaudeAgentSdkOptions {
  model: string;
  /** `CLAUDE_CODE_OAUTH_TOKEN`: token de la suscripción. Nunca se registra. */
  oauthToken: string;
  query?: AgentSdkQuery;
  timeoutMs?: number;
}

interface MensajeResultado {
  type: "result";
  subtype: string;
  result?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

const esResultado = (m: unknown): m is MensajeResultado => typeof m === "object" && m !== null && (m as { type?: unknown }).type === "result";

async function sdkPorDefecto(): Promise<AgentSdkQuery> {
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  return sdk.query as unknown as AgentSdkQuery;
}

/**
 * Proveedor por defecto: el SDK de Agent de Claude con la suscripción de Paulo. Un solo turno y sin ninguna
 * herramienta: el modelo solo redacta texto. El entorno del subproceso se construye desde cero, sin los secretos
 * de Atalaya, y no se leen ajustes del disco (`settingSources: []`).
 */
export function createClaudeAgentSdkProvider(opciones: ClaudeAgentSdkOptions): SummaryProvider {
  return {
    name: "claude-agent-sdk",
    model: opciones.model,
    async generate(peticion: SummaryRequest) {
      const consulta = opciones.query ?? (await sdkPorDefecto());
      const control = new AbortController();
      const plazo = setTimeout(() => control.abort(), opciones.timeoutMs ?? AI_REQUEST_TIMEOUT_MS);
      peticion.signal?.addEventListener("abort", () => control.abort(), { once: true });
      try {
        const flujo = consulta({
          prompt: peticion.user,
          options: {
            model: opciones.model,
            systemPrompt: peticion.system,
            allowedTools: [],
            maxTurns: 1,
            settingSources: [],
            abortController: control,
            env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", CLAUDE_CODE_OAUTH_TOKEN: opciones.oauthToken },
          },
        });
        for await (const mensaje of flujo) {
          if (!esResultado(mensaje)) continue;
          if (mensaje.subtype !== "success" || typeof mensaje.result !== "string") throw new SummaryProviderError("rechazado");
          return { text: mensaje.result, inputTokens: mensaje.usage?.input_tokens ?? null, outputTokens: mensaje.usage?.output_tokens ?? null };
        }
        throw new SummaryProviderError("respuesta_no_valida");
      } catch (error) {
        if (error instanceof SummaryProviderError) throw error;
        throw new SummaryProviderError(control.signal.aborted ? "tiempo_agotado" : "no_disponible");
      } finally {
        clearTimeout(plazo);
      }
    },
  };
}
