import { describe, expect, it } from "vitest";
import { extractoTexto, parsearMarkdown } from "./markdown";

describe("markdown del asesor", () => {
  it("reconoce títulos por su nivel", () => {
    const bloques = parsearMarkdown("# Plan\n\n## Palabras clave\n\nTexto.");
    expect(bloques[0]).toEqual({ tipo: "titulo", nivel: 1, texto: "Plan" });
    expect(bloques[1]).toEqual({ tipo: "titulo", nivel: 2, texto: "Palabras clave" });
    expect(bloques[2]).toEqual({ tipo: "parrafo", texto: "Texto." });
  });

  it("separa listas con viñeta y listas numeradas, con su anidamiento", () => {
    const conVineta = parsearMarkdown("- uno\n  - dentro\n- dos");
    expect(conVineta).toEqual([
      {
        tipo: "lista",
        ordenada: false,
        items: [
          { texto: "uno", nivel: 0 },
          { texto: "dentro", nivel: 1 },
          { texto: "dos", nivel: 0 },
        ],
      },
    ]);
    const numerada = parsearMarkdown("1. primero\n2. segundo");
    expect(numerada).toEqual([{ tipo: "lista", ordenada: true, items: [{ texto: "primero", nivel: 0 }, { texto: "segundo", nivel: 0 }] }]);
  });

  it("extrae las tablas en filas y columnas", () => {
    const bloques = parsearMarkdown("| Idea | Impacto |\n| --- | --- |\n| Título | Alto |\n| Enlaces | Medio |");
    expect(bloques).toEqual([
      { tipo: "tabla", cabecera: ["Idea", "Impacto"], filas: [["Título", "Alto"], ["Enlaces", "Medio"]] },
    ]);
  });

  it("respeta los bloques de código y su lenguaje, sin interpretar lo de dentro", () => {
    const bloques = parsearMarkdown("```html\n<h1>Título</h1>\n```");
    expect(bloques).toEqual([{ tipo: "codigo", texto: "<h1>Título</h1>", lenguaje: "html" }]);
  });

  it("junta las líneas de un párrafo y reconoce citas y separadores", () => {
    expect(parsearMarkdown("Una frase\nque sigue")).toEqual([{ tipo: "parrafo", texto: "Una frase que sigue" }]);
    expect(parsearMarkdown("> Nota importante")).toEqual([{ tipo: "cita", texto: "Nota importante" }]);
    expect(parsearMarkdown("---")).toEqual([{ tipo: "separador" }]);
  });

  it("no inventa estructura donde no la hay", () => {
    expect(parsearMarkdown("Texto normal.\n\nOtro párrafo.")).toEqual([
      { tipo: "parrafo", texto: "Texto normal." },
      { tipo: "parrafo", texto: "Otro párrafo." },
    ]);
  });

  it("un texto con HTML se queda en párrafo: no se interpreta nada", () => {
    const bloques = parsearMarkdown("<script>alert(1)</script>");
    expect(bloques).toEqual([{ tipo: "parrafo", texto: "<script>alert(1)</script>" }]);
  });

  it("el extracto de un plan sale en texto plano, sin marcas", () => {
    expect(extractoTexto("## Prioridad: **convertir** impresiones")).toBe("Prioridad: convertir impresiones");
    expect(extractoTexto("1. `artcraft apps` y más")).toBe("artcraft apps y más");
    expect(extractoTexto("- [Code IA](https://codeia.dev) gana")).toBe("Code IA gana");
    expect(extractoTexto("Texto normal sin marcas")).toBe("Texto normal sin marcas");
  });
});
