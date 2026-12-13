import { describe, expect, it } from "vitest";
import { CSV_FILAS_MAX, celdaNumero, celdaTexto, csvEnStreaming, lineaCsv, numero, texto } from "./csv";

async function leer(flujo: ReadableStream<Uint8Array>): Promise<string> {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await new Response(flujo).arrayBuffer());
}

describe("csv", () => {
  it("neutraliza los inicios de fórmula y el canario de HYPERLINK", () => {
    expect(celdaTexto('=HYPERLINK("http://x","clic")')).toBe(`"'=HYPERLINK(""http://x"",""clic"")"`);
    for (const inicio of ["=1+1", "+1", "-1", "@SUMA(A1)", "\tx", "\rx"]) expect(celdaTexto(inicio).replace(/^"/, "").startsWith("'")).toBe(true);
  });
  it("neutraliza también la fórmula tras espacios o saltos de línea iniciales", () => {
    for (const inicio of [' =HYPERLINK("http://x","clic")', "\n=1+1", "  \n+SUMA(A1)", "\u00a0@cmd"]) {
      const celda = celdaTexto(inicio);
      expect(celda.replace(/^"/, "").startsWith("'")).toBe(true);
    }
    expect(celdaTexto("texto normal =1")).toBe("texto normal =1");
  });
  it("escapa comillas, separador y saltos de línea", () => {
    expect(celdaTexto('di "hola"')).toBe('"di ""hola"""');
    expect(celdaTexto("a;b")).toBe('"a;b"');
    expect(celdaTexto("a\nb")).toBe('"a\nb"');
  });
  it("deja pasar los negativos solo en columnas numéricas tipadas", () => {
    expect(celdaNumero(-3)).toBe("-3");
    expect(celdaNumero(1.5)).toBe("1,5");
    expect(celdaNumero(null)).toBe("");
    expect(celdaTexto("-3")).toBe("'-3");
  });
  it("une las celdas con punto y coma", () => {
    expect(lineaCsv([texto("a"), numero(2), texto(null)])).toBe("a;2;");
  });
  it("emite BOM, cabecera y se corta en el tope de filas", async () => {
    let recortado = false;
    function* muchas() {
      for (let i = 0; i < CSV_FILAS_MAX + 5; i += 1) yield [numero(i)];
    }
    const cuerpo = await leer(csvEnStreaming(["n"], muchas(), { onRecortado: () => (recortado = true) }));
    expect(cuerpo.startsWith("﻿n\r\n")).toBe(true);
    expect(cuerpo.split("\r\n").filter((l) => l !== "")).toHaveLength(CSV_FILAS_MAX + 1);
    expect(recortado).toBe(true);
  });
});

describe("csvEnStreamingAsync", () => {
  it("emite las filas de un iterador asíncrono y neutraliza fórmulas", async () => {
    const { csvEnStreamingAsync } = await import("./csv");
    async function* filas() {
      yield [texto('=HYPERLINK("http://x","clic")'), numero(1)];
      yield [texto("b"), numero(2)];
    }
    const cuerpo = await leer(csvEnStreamingAsync(["a", "n"], filas()));
    expect(cuerpo).toContain(`"'=HYPERLINK(""http://x"",""clic"")";1`);
    expect(cuerpo).toContain("b;2");
  });
  it("avisa del error del iterador y corta el flujo", async () => {
    const { csvEnStreamingAsync } = await import("./csv");
    let avisado = false;
    async function* roto() {
      yield [numero(1)];
      throw new Error("fallo");
    }
    await expect(leer(csvEnStreamingAsync(["n"], roto(), { onError: () => (avisado = true) }))).rejects.toThrow();
    expect(avisado).toBe(true);
  });
});
