import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { AyudaClaveGoogle, PasosClaveGoogle } from "./pasos-clave-google";

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("PasosClaveGoogle", () => {
  it("explica cómo crear la clave y enlaza la consola de Google en una pestaña nueva", async () => {
    const html = await aTexto(<PasosClaveGoogle />);
    expect(html).toContain("Cómo obtener la clave");
    expect(html).toContain("Chrome UX Report API");
    expect(html).toContain("PageSpeed Insights API");
    expect(html).toContain("console.cloud.google.com/apis/library/chrome-uxreport.googleapis.com");
    expect(html).toContain("console.cloud.google.com/apis/library/pagespeedonline.googleapis.com");
    expect(html).toContain("console.cloud.google.com/apis/credentials");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer noopener"');
  });
});

describe("AyudaClaveGoogle", () => {
  it("muestra el disparador y el popover arranca cerrado: los pasos no ocupan la página", async () => {
    const html = await aTexto(<AyudaClaveGoogle />);
    expect(html).toContain("¿Cómo obtengo la clave?");
    expect(html).not.toContain("Cómo obtener la clave");
    expect(html).not.toContain("console.cloud.google.com");
  });
});