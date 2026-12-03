import { describe, expect, it } from "vitest";
import { createAnthropicProvider, createOpenAiProvider, type AiFetch } from "./http-providers";
import { createClaudeAgentSdkProvider, type AgentSdkQuery } from "./claude-agent-sdk";
import type { AiMessage, SummaryRequest } from "./provider";

const historial: AiMessage[] = [
  { role: "user", content: "¿Qué keywords me faltan?" },
  { role: "assistant", content: "Tres: cursos, bootcamp y academia." },
];

const peticion = (extra: Partial<SummaryRequest> = {}): SummaryRequest => ({ system: "sistema", user: "datos", maxTokens: 50, messages: historial, ...extra });

/** Doble de red que guarda el cuerpo enviado y responde lo que se le pida. */
function fetchDoble(cuerpo: unknown = { content: [{ type: "text", text: "ok" }], usage: { input_tokens: 1, output_tokens: 1 } }) {
  const enviados: { url: string; cuerpo: Record<string, unknown>; signal: AbortSignal }[] = [];
  const fn: AiFetch = async (url, init) => {
    enviados.push({ url, cuerpo: JSON.parse(init.body) as Record<string, unknown>, signal: init.signal });
    return { status: 200, text: async () => JSON.stringify(cuerpo) };
  };
  return { fn, enviados };
}

describe("historial en la API de Anthropic", () => {
  it("envía los turnos anteriores y el actual, en orden, y el sistema aparte", async () => {
    const { fn, enviados } = fetchDoble();
    await createAnthropicProvider({ model: "m", apiKey: "k", fetch: fn }).generate(peticion());
    expect(enviados[0]!.cuerpo.system).toBe("sistema");
    expect(enviados[0]!.cuerpo.messages).toEqual([...historial, { role: "user", content: "datos" }]);
  });

  it("el informe sigue enviando un solo turno", async () => {
    const { fn, enviados } = fetchDoble();
    await createAnthropicProvider({ model: "m", apiKey: "k", fetch: fn }).generate({ system: "s", user: "u", maxTokens: 10 });
    expect(enviados[0]!.cuerpo.messages).toEqual([{ role: "user", content: "u" }]);
  });
});

describe("historial en la API compatible con OpenAI", () => {
  it("antepone el sistema y después el historial con el turno actual", async () => {
    const { fn, enviados } = fetchDoble({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    await createOpenAiProvider({ model: "m", apiKey: "k", baseUrl: "https://ia.example/v1", fetch: fn }).generate(peticion());
    expect(enviados[0]!.cuerpo.messages).toEqual([{ role: "system", content: "sistema" }, ...historial, { role: "user", content: "datos" }]);
  });
});

describe("historial en el SDK de Claude", () => {
  const sdkDoble = () => {
    const prompts: string[] = [];
    const opciones: Record<string, unknown>[] = [];
    const query: AgentSdkQuery = async function* ({ prompt, options }) {
      prompts.push(prompt);
      opciones.push(options);
      yield { type: "result", subtype: "success", result: "ok", usage: { input_tokens: 2, output_tokens: 3 } };
    };
    return { query, prompts, opciones };
  };

  it("mete la conversación en el único prompt y mantiene un solo turno y ninguna herramienta", async () => {
    const { query, prompts, opciones } = sdkDoble();
    await createClaudeAgentSdkProvider({ model: "m", oauthToken: "t", query }).generate(peticion());
    expect(prompts[0]).toContain("Asistente: Tres: cursos, bootcamp y academia.");
    expect(prompts[0]!.endsWith("datos")).toBe(true);
    expect(opciones[0]).toMatchObject({ maxTurns: 1, tools: [], settingSources: [] });
  });

  it("sin plazo en la petición manda el del proveedor, y con plazo manda el de la petición", async () => {
    // Se cuelga hasta que le abortan. Se comprueba el estado antes de escuchar para no perder el aviso si el plazo
    // se cumple mientras el iterable arranca.
    const colgado = (): AgentSdkQuery =>
      ({ options }) => ({
        [Symbol.asyncIterator]: () => ({
          next: async (): Promise<IteratorResult<unknown>> => {
            const control = options.abortController as AbortController;
            if (!control.signal.aborted) await new Promise<void>((listo) => control.signal.addEventListener("abort", () => listo(), { once: true }));
            throw new Error("abortado");
          },
        }),
      });
    // Plazo del proveedor (50 ms): no hay plazo en la petición.
    const sinPlazo = { system: "s", user: "datos", maxTokens: 50, messages: historial };
    await expect(createClaudeAgentSdkProvider({ model: "m", oauthToken: "t", query: colgado(), timeoutMs: 50 }).generate(sinPlazo)).rejects.toMatchObject({ code: "tiempo_agotado" });
    // Plazo de la petición (50 ms) frente a 60 s del proveedor: manda el de la petición.
    await expect(createClaudeAgentSdkProvider({ model: "m", oauthToken: "t", query: colgado(), timeoutMs: 60_000 }).generate(peticion({ timeoutMs: 50 }))).rejects.toMatchObject({ code: "tiempo_agotado" });
  });
});
