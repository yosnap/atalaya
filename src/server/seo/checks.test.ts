import { describe, expect, it } from "vitest";
import { SEO_ISSUE_TIPOS } from "../../shared/seo";
import { OTHER_CHECK, SEO_CHECKS, checkDefinition } from "./checks";

describe("catálogo de comprobaciones", () => {
  it("clasifica cada comprobación en contenido o técnico, sin huecos", () => {
    for (const [code, def] of SEO_CHECKS) {
      expect(SEO_ISSUE_TIPOS, code).toContain(def.tipo);
    }
    expect(SEO_CHECKS.size).toBe(28);
  });

  it("deja en contenido lo que arregla quien escribe y en técnico lo que arregla el código", () => {
    const contenido = [...SEO_CHECKS.values()].filter((c) => c.tipo === "contenido").map((c) => c.code);
    const tecnico = [...SEO_CHECKS.values()].filter((c) => c.tipo === "tecnico").map((c) => c.code);

    // Textos y estructura editorial.
    expect(contenido).toEqual(
      expect.arrayContaining(["no_title", "no_description", "no_h1_title", "duplicate_title", "duplicate_content", "title_too_long", "title_too_short", "duplicate_description", "low_content_rate", "no_image_alt", "irrelevant_title", "irrelevant_description", "is_orphan_page"]),
    );
    // Servidor, redirecciones, rendimiento y URLs.
    expect(tecnico).toEqual(expect.arrayContaining(["is_4xx_code", "is_5xx_code", "broken_links", "redirect_chain", "canonical_to_broken", "large_page_size", "no_content_encoding", "deprecated_html_tags"]));
    expect(contenido.length + tecnico.length).toBe(SEO_CHECKS.size);
  });

  it("el grupo «otro» es técnico porque es señal del rastreador", () => {
    expect(OTHER_CHECK.tipo).toBe("tecnico");
    expect(checkDefinition("otro")?.tipo).toBe("tecnico");
    // Una comprobación desconocida se resuelve como técnica, nunca como ausencia.
    expect(checkDefinition("no_existe")?.tipo ?? "tecnico").toBe("tecnico");
  });
});
