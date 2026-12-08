import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { PasosClaveGoogle } from "./pasos-clave-google";

describe("PasosClaveGoogle", () => {
  it("explica cómo crear la clave y enlaza la consola de Google en una pestaña nueva", async () => {
    const { prelude } = await prerender(<PasosClaveGoogle />);
    const html = await new Response(prelude).text();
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