import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { CampoContrasena } from "./campo-contrasena";

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("CampoContrasena", () => {
  it("nace oculto, con un botón real para ver lo escrito y su nombre accesible", async () => {
    const html = await aTexto(<CampoContrasena id="password" name="password" autoComplete="current-password" />);
    expect(html).toMatch(/<input[^>]*type="password"/);
    expect(html).toContain('aria-label="Mostrar la contraseña"');
    expect(html).toContain('aria-pressed="false"');
    // El botón es un control con tipo propio: dentro de un formulario no lo envía.
    expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-label="Mostrar la contraseña"/);
  });

  it("conserva lo que exige el navegador para no rellenar mal una contraseña", async () => {
    const html = await aTexto(<CampoContrasena id="password" name="password" autoComplete="current-password" />);
    // React conserva el nombre de la propiedad al prerenderizar: se compara sin distinguir mayúsculas.
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html).toMatch(/autocapitalize="off"/i);
    expect(html).toMatch(/autocorrect="off"/i);
    expect(html).toMatch(/spellcheck="false"/i);
  });

  it("deja sitio al botón para que el texto no quede debajo del icono", async () => {
    const html = await aTexto(<CampoContrasena id="password" name="password" />);
    expect(html).toContain("pr-12");
  });
});
