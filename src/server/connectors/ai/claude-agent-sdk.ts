import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AI_REQUEST_TIMEOUT_MS, SummaryProviderError, conHistorial, type SummaryProvider, type SummaryRequest } from "./provider";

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

/** Herramientas integrales de Claude Code que se deniegan además de `tools: []`, por si una versión del SDK ignorase la lista vacía. */
export const SDK_TOOLS_DENEGADAS = ["Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Glob", "Grep", "WebFetch", "WebSearch", "Task", "Agent", "TodoWrite", "SlashCommand", "Skill"];

const esResultado = (m: unknown): m is MensajeResultado => typeof m === "object" && m !== null && (m as { type?: unknown }).type === "result";

/** Un evento parcial del SDK: llega con `includePartialMessages` y trae el delta de texto ya generado. */
interface MensajeParcial {
  type: "stream_event";
  event?: { type?: string; delta?: { type?: string; text?: string } };
}

const textoDeParcial = (m: unknown): string | undefined => {
  if (typeof m !== "object" || m === null || (m as { type?: unknown }).type !== "stream_event") return undefined;
  const evento = (m as MensajeParcial).event;
  if (evento?.type !== "content_block_delta") return undefined;
  return evento.delta?.type === "text_delta" && typeof evento.delta.text === "string" ? evento.delta.text : undefined;
};

async function sdkPorDefecto(): Promise<AgentSdkQuery> {
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  return sdk.query as unknown as AgentSdkQuery;
}

/**
 * Proveedor por defecto: el SDK de Agent de Claude con la suscripción de Paulo. Un solo turno y sin ninguna
 * herramienta: el modelo solo redacta texto. El historial del chat viaja dentro del propio `prompt`, delimitado y
 * rotulado. El entorno del subproceso se construye desde cero, sin los secretos de Atalaya, y no se leen ajustes del
 * disco (`settingSources: []`).
 */
export function createClaudeAgentSdkProvider(opciones: ClaudeAgentSdkOptions): SummaryProvider {
  /** Prepara una llamada: consulta, directorio temporal, plazo y aborto. Lo usan `generate` y `generateStream`. */
  async function preparar(peticion: SummaryRequest, parciales: boolean) {
    const consulta = opciones.query ?? (await sdkPorDefecto());
    const directorio = await mkdtemp(join(tmpdir(), "atalaya-resumen-"));
    const control = new AbortController();
    const plazo = setTimeout(() => control.abort(), peticion.timeoutMs ?? opciones.timeoutMs ?? AI_REQUEST_TIMEOUT_MS);
    peticion.signal?.addEventListener("abort", () => control.abort(), { once: true });
    const flujo = consulta({
      prompt: conHistorial(peticion),
      options: {
        model: opciones.model,
        systemPrompt: peticion.system,
        tools: [],
        allowedTools: [],
        disallowedTools: SDK_TOOLS_DENEGADAS,
        permissionMode: "dontAsk",
        cwd: directorio,
        maxTurns: 1,
        settingSources: [],
        abortController: control,
        includePartialMessages: parciales,
        env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", CLAUDE_CODE_OAUTH_TOKEN: opciones.oauthToken },
      },
    });
    const limpiar = async () => {
      clearTimeout(plazo);
      await rm(directorio, { recursive: true, force: true }).catch(() => undefined);
    };
    return { flujo, control, limpiar };
  }

  return {
    name: "claude-agent-sdk",
    model: opciones.model,
    async generateStream(peticion: SummaryRequest) {
      const { flujo, control, limpiar } = await preparar(peticion, true);
      async function* trozos() {
        try {
          let acumulado = "";
          for await (const mensaje of flujo) {
            const delta = textoDeParcial(mensaje);
            if (delta) {
              acumulado += delta;
              yield { tipo: "delta" as const, texto: delta };
              continue;
            }
            if (!esResultado(mensaje)) continue;
            if (mensaje.subtype !== "success" || typeof mensaje.result !== "string") throw new SummaryProviderError("rechazado");
            yield {
              tipo: "fin" as const,
              completion: { text: mensaje.result, inputTokens: mensaje.usage?.input_tokens ?? null, outputTokens: mensaje.usage?.output_tokens ?? null },
            };
            return;
          }
          // Sin mensaje de resultado no hay respuesta válida, aunque haya llegado texto parcial: no se guarda a medias.
          throw new SummaryProviderError(acumulado === "" ? "respuesta_no_valida" : "rechazado");
        } catch (error) {
          if (error instanceof SummaryProviderError) throw error;
          throw new SummaryProviderError(control.signal.aborted ? "tiempo_agotado" : "no_disponible");
        } finally {
          await limpiar();
        }
      }
      return trozos();
    },
    async generate(peticion: SummaryRequest) {
      const consulta = opciones.query ?? (await sdkPorDefecto());
      // Directorio vacío y propio de cada llamada: aunque el modelo consiguiese una herramienta, no vería nada del trabajador.
      const directorio = await mkdtemp(join(tmpdir(), "atalaya-resumen-"));
      const control = new AbortController();
      const plazo = setTimeout(() => control.abort(), peticion.timeoutMs ?? opciones.timeoutMs ?? AI_REQUEST_TIMEOUT_MS);
      peticion.signal?.addEventListener("abort", () => control.abort(), { once: true });
      try {
        const flujo = consulta({
          prompt: conHistorial(peticion),
          options: {
            model: opciones.model,
            systemPrompt: peticion.system,
            tools: [],
            allowedTools: [],
            disallowedTools: SDK_TOOLS_DENEGADAS,
            permissionMode: "dontAsk",
            cwd: directorio,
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
        await rm(directorio, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  };
}
