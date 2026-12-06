import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LogoAtalaya } from "@/components/logo-atalaya";

/** Relación de contraste WCAG 2.x entre dos colores hex de 6 dígitos. */
function contraste(primer: string, segundo: string): number {
  const canal = (hex: string, posicion: number): number => {
    const c = parseInt(hex.slice(posicion, posicion + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminancia = (hex: string): number => 0.2126 * canal(hex, 1) + 0.7152 * canal(hex, 3) + 0.0722 * canal(hex, 5);
  const altos = [luminancia(primer), luminancia(segundo)].sort((x, y) => y - x);
  const alto = altos[0] ?? 1;
  const bajo = altos[1] ?? 0;
  return (alto + 0.05) / (bajo + 0.05);
}

describe("LogoAtalaya", () => {
  it("lleva la palabra «atalaya» como texto accesible y el isotipo decorativo", () => {
    const html = renderToString(<LogoAtalaya />);
    expect(html).toContain("atalaya");
    expect(html).toContain("aria-hidden=\"true\"");
  });

  it("el faro usa el token del tema por defecto y el violeta aclarado sobre oscuro", () => {
    expect(renderToString(<LogoAtalaya />)).toContain("var(--faro)");
    expect(renderToString(<LogoAtalaya sobreOscuro />)).toContain("#a78bfa");
  });

  // Criterio 1 de aceptación: contraste ≥ 3:1 del logo medido en cada contexto y tema
  // (iconos funcionales, WCAG 1.4.11). Los valores son los tokens reales de app.css.
  describe("contraste medido", () => {
    it("el faro y la torre superan 3:1 en los tres contextos y los dos temas", () => {
      // Faro en superficies claras (panel y fondo del tema claro).
      expect(contraste("#6d3fc0", "#ffffff")).toBeGreaterThanOrEqual(3);
      expect(contraste("#6d3fc0", "#f7f7f4")).toBeGreaterThanOrEqual(3);
      // Faro en tema oscuro (panel y fondo).
      expect(contraste("#a78bfa", "#161e2a")).toBeGreaterThanOrEqual(3);
      expect(contraste("#a78bfa", "#10161f")).toBeGreaterThanOrEqual(3);
      // Faro sobre la barra lateral, azul noche en los dos temas.
      expect(contraste("#a78bfa", "#0f1f3a")).toBeGreaterThanOrEqual(3);
      expect(contraste("#a78bfa", "#0a1428")).toBeGreaterThanOrEqual(3);
      // Torre en blanco sobre la barra lateral (los dos temas) y en el favicon.
      expect(contraste("#ffffff", "#0f1f3a")).toBeGreaterThanOrEqual(3);
      expect(contraste("#ffffff", "#0a1428")).toBeGreaterThanOrEqual(3);
    });
  });
});