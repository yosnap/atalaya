import { describe, expect, it } from "vitest";
import { AI_CHAT_TIMEOUT_MS, AI_REQUEST_TIMEOUT_MS, conHistorial, type AiMessage, type SummaryRequest } from "./provider";

const historial: AiMessage[] = [
  { role: "user", content: "¿Qué keywords me faltan?" },
  { role: "assistant", content: "Te faltan tres: cursos, bootcamp y academia." },
];

const peticion = (extra: Partial<SummaryRequest> = {}): SummaryRequest => ({ system: "s", user: "DATOS + pregunta", maxTokens: 100, messages: historial, ...extra });

describe("contrato multi-turno", () => {
  it("sin historial el texto es el turno actual, como en el informe", () => {
    expect(conHistorial({ system: "s", user: "bloque", maxTokens: 10 })).toBe("bloque");
    expect(conHistorial({ system: "s", user: "bloque", maxTokens: 10, messages: [] })).toBe("bloque");
  });

  it("con historial, la conversación va delimitada y rotulada antes del turno actual", () => {
    const texto = conHistorial(peticion());
    expect(texto).toContain("<<<CONVERSACION>>>");
    expect(texto).toContain("<<<FIN_CONVERSACION>>>");
    expect(texto).toContain("Usuario: ¿Qué keywords me faltan?");
    expect(texto).toContain("Asistente: Te faltan tres");
    expect(texto.endsWith("DATOS + pregunta")).toBe(true);
    expect(texto.indexOf("<<<FIN_CONVERSACION>>>")).toBeLessThan(texto.indexOf("DATOS + pregunta"));
  });

  it("el historial no se confunde con las marcas del bloque de datos", () => {
    const texto = conHistorial({ system: "s", user: "pregunta", maxTokens: 10, messages: [{ role: "user", content: "uno" }] });
    expect(texto).not.toContain("<<<DATOS>>>");
  });

  it("los plazos dejan sitio a una respuesta larga sin dejar el de siempre", () => {
    expect(AI_CHAT_TIMEOUT_MS).toBeGreaterThan(AI_REQUEST_TIMEOUT_MS);
    expect(AI_REQUEST_TIMEOUT_MS).toBe(60_000);
    expect(AI_CHAT_TIMEOUT_MS).toBe(120_000);
  });
});

describe("streaming opcional", () => {
  it("el proveedor del SDK emite deltas y cierra con el texto completo y los tokens", async () => {
    const { createClaudeAgentSdkProvider } = await import("./claude-agent-sdk");
    const mensajes = [
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hola " } } },
      { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "mundo" } } },
      { type: "result", subtype: "success", result: "Hola mundo", usage: { input_tokens: 5, output_tokens: 2 } },
    ];
    const proveedor = createClaudeAgentSdkProvider({
      model: "claude-prueba",
      oauthToken: "token-de-prueba",
      query: async function* () {
        for (const m of mensajes) yield m;
      },
      timeoutMs: 1_000,
    });
    const trozos: { tipo: string; texto?: string }[] = [];
    let fin: { text: string; outputTokens: number | null } | undefined;
    const flujo = await proveedor.generateStream!({ system: "s", user: "u", maxTokens: 100 });
    for await (const trozo of flujo) {
      if (trozo.tipo === "delta") trozos.push({ tipo: "delta", texto: trozo.texto });
      else fin = { text: trozo.completion.text, outputTokens: trozo.completion.outputTokens };
    }
    expect(trozos.map((t) => t.texto)).toEqual(["Hola ", "mundo"]);
    expect(fin).toEqual({ text: "Hola mundo", outputTokens: 2 });
  });

  it("sin mensaje de resultado no hay respuesta: no se da por buena una respuesta a medias", async () => {
    const { createClaudeAgentSdkProvider } = await import("./claude-agent-sdk");
    const proveedor = createClaudeAgentSdkProvider({
      model: "claude-prueba",
      oauthToken: "token-de-prueba",
      query: async function* () {
        yield { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "a medias" } } };
      },
      timeoutMs: 1_000,
    });
    const flujo = await proveedor.generateStream!({ system: "s", user: "u", maxTokens: 100 });
    await expect(
      (async () => {
        for await (const _ of flujo) void _;
      })(),
    ).rejects.toMatchObject({ code: "rechazado" });
  });

  it("los proveedores por API no implementan streaming y la superficie lo sabe", async () => {
    const { createSummaryProvider } = await import("./factory");
    const proveedor = createSummaryProvider(
      { AI_PROVIDER: "openai", OPENAI_API_KEY: "clave", OPENAI_BASE_URL: "https://api.openai.com/v1", AI_MODEL: "gpt-prueba" } as never,
      { fetch: (async () => new Response("{}")) as never },
    );
    expect(proveedor).not.toBeNull();
    expect(proveedor!.generateStream).toBeUndefined();
  });
});
