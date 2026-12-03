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
