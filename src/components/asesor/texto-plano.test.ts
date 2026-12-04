import { describe, expect, it } from "vitest";
import { bloquesDeTexto } from "./texto-plano";

describe("texto del asesor con estructura", () => {
  it("reconoce títulos numerados, viñetas y párrafos", () => {
    const texto = ["PLAN SEO", "", "1) Palabras clave", "· artcraft: navegacional", "· code ia: marca", "", "2) Página y título", "· Reescribir el blog"].join("\n");
    const bloques = bloquesDeTexto(texto);
    expect(bloques.map((b) => b.tipo)).toEqual(["parrafo", "titulo", "titulo"]);
    expect(bloques[1]).toMatchObject({ tipo: "titulo", texto: "Palabras clave" });
    expect(bloques[1]!.lineas).toHaveLength(2);
    expect(bloques[2]).toMatchObject({ tipo: "titulo", texto: "Página y título" });
  });

  it("una lista sin título también se reconoce", () => {
    const bloques = bloquesDeTexto("· uno\n· dos");
    expect(bloques).toEqual([{ tipo: "vinetas", lineas: ["· uno", "· dos"] }]);
  });

  it("no inventa estructura donde no la hay y conserva el texto tal cual", () => {
    const bloques = bloquesDeTexto("Una frase larga\nque sigue en la línea siguiente.");
    expect(bloques).toEqual([{ tipo: "parrafo", lineas: ["Una frase larga", "que sigue en la línea siguiente."] }]);
  });

  it("no interpreta HTML ni Markdown: todo es texto", () => {
    const bloques = bloquesDeTexto("<script>alert(1)</script>\n\n**negrita**");
    expect(bloques[0]).toMatchObject({ tipo: "parrafo", lineas: ["<script>alert(1)</script>"] });
    expect(bloques[1]).toMatchObject({ tipo: "parrafo", lineas: ["**negrita**"] });
  });
});
