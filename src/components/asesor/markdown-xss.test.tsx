import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { MarkdownAsesor } from "./markdown";

/**
 * El renderizador del asesor pinta Markdown sin HTML: lo que Trae el modelo (o un adjunto que se le cuela)
 * nunca puede acabar en etiquetas del DOM. Se comprueba sobre el HTML servido, no sobre el árbol.
 */

async function aHtml(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("MarkdownAsesor no ejecuta nada de lo que trae el modelo", () => {
  it("el HTML de la respuesta queda como texto, no como etiqueta", async () => {
    const html = await aHtml(<MarkdownAsesor texto={"<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>\n\n[enlace](javascript:alert(3))"} />);
    // Lo hostil aparece como texto escapado; no hay ninguna etiqueta ni atributo real.
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain("&lt;script&gt;");
    // La línea del img queda entera como texto escapado: no hay atributo real que ejecute nada.
    expect(html).toContain("&lt;img src=x onerror=alert(2)&gt;");
  });

  it("un fragmento a mitad de stream (marca incompleta) tampoco se abre", async () => {
    const html = await aHtml(<MarkdownAsesor texto="texto <scr" />);
    expect(html).not.toContain("<scr");
    expect(html).toContain("&lt;scr");
  });

  it("el Markdown sigue pintándose: negrita y código", async () => {
    const html = await aHtml(<MarkdownAsesor texto={"**negrita** y `código`"} />);
    expect(html).toMatch(/<strong[^>]*>negrita<\/strong>/);
    expect(html).toMatch(/<code[^>]*>código<\/code>/);
  });
});