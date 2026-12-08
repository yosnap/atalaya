import { describe, expect, it } from "vitest";
import { PLAIN_TEXT_MAX_CHARS, sanitizePlainText } from "./plain-text";

describe("sanitizePlainText", () => {
  it("conserva los saltos de línea, que es lo que un plan necesita", () => {
    const plan = "1. Cursos de programación · intención transaccional\n2. Bootcamp · intención comercial\n3. Academia · informativo";
    expect(sanitizePlainText(plan)).toBe(plan);
  });

  it("quita los emoticonos, también los compuestos y las banderas", () => {
    expect(sanitizePlainText("Buen plan 🚀 para la web")).toBe("Buen plan  para la web");
    expect(sanitizePlainText("Equipo 👨‍👩‍👧 y bandera 🇪🇸")).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("quita el HTML y los comentarios", () => {
    expect(sanitizePlainText("<p>Hola</p><script>alert(1)</script>")).toBe("Holaalert(1)");
    expect(sanitizePlainText("Texto <!-- oculto --> visible")).toBe("Texto  visible");
  });

  it("quita los enlaces, pero no las palabras", () => {
    expect(sanitizePlainText("Mira https://codeia.dev/precios y decide")).toBe("Mira  y decide");
    expect(sanitizePlainText("Mira [la guía](https://codeia.dev/guia) de cursos")).toBe("Mira la guía de cursos");
    expect(sanitizePlainText("El dominio codeia.dev aparece en la respuesta")).toBe("El dominio codeia.dev aparece en la respuesta");
  });

  it("quita el marcado de Markdown y deja la estructura legible", () => {
    expect(sanitizePlainText("## Títulos\n**importante** y `código`")).toBe("Títulos\nimportante y código");
    expect(sanitizePlainText("- uno\n- dos")).toBe("· uno\n· dos");
  });

  it("no colapsa el espaciado ni deja líneas en blanco de más", () => {
    expect(sanitizePlainText("uno\n\n\n\ndos")).toBe("uno\n\ndos");
    expect(sanitizePlainText("uno   \ndos\t")).toBe("uno\ndos");
  });

  it("quita los caracteres de control sin tocar el tabulador ni el salto", () => {
    expect(sanitizePlainText("a\u0000b\u001Fc\u007Fd")).toBe("abcd");
    expect(sanitizePlainText("a\tb\nc")).toBe("a\tb\nc");
  });

  it("acota por palabra y no parte una palabra a la mitad", () => {
    const largo = Array.from({ length: 2_000 }, (_, i) => `palabra${i}`).join(" ");
    const limpio = sanitizePlainText(largo)!;
    expect(limpio.length).toBeLessThanOrEqual(PLAIN_TEXT_MAX_CHARS);
    expect(limpio.endsWith("palabra")).toBe(false);
    expect(largo.startsWith(limpio)).toBe(true);
    expect(limpio.endsWith(" ")).toBe(false);
  });

  it("devuelve undefined cuando no queda nada que mostrar", () => {
    expect(sanitizePlainText("")).toBeUndefined();
    expect(sanitizePlainText("   \n\n  ")).toBeUndefined();
    expect(sanitizePlainText("🚀🚀🚀")).toBeUndefined();
  });
});

describe("sanitizeAsesorMarkdown", () => {
  it("conserva títulos, listas, negritas, código y tablas", async () => {
    const { sanitizeAsesorMarkdown } = await import("./plain-text");
    const plan = ["## Plan", "", "- **Título**: reescribirlo", "1. Primero", "", "| A | B |", "| --- | --- |", "| 1 | 2 |", "", "```js", "x()", "```"].join("\n");
    expect(sanitizeAsesorMarkdown(plan)).toBe(plan);
  });

  it("quita el HTML, las imágenes y los emoticonos", async () => {
    const { sanitizeAsesorMarkdown } = await import("./plain-text");
    const salida = sanitizeAsesorMarkdown("<script>alert(1)</script> ![foto](https://x.test/a.png) Plan 🚀");
    expect(salida).not.toMatch(/<script|!\[|\p{Extended_Pictographic}/u);
    expect(salida).toContain("Plan");
  });

  it("un enlace se queda en su texto: la respuesta del asesor no ofrece enlaces", async () => {
    const { sanitizeAsesorMarkdown } = await import("./plain-text");
    expect(sanitizeAsesorMarkdown("[la guía](javascript:alert(1))")).toBe("la guía");
    expect(sanitizeAsesorMarkdown("[la guía](https://codeia.dev/guia)")).toBe("la guía");
  });
});
