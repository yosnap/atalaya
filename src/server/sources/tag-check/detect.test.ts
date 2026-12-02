import { describe, expect, it } from "vitest";
import { detectTags } from "./detect";

const GA4 = `<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABCD1234"></script><script>gtag('config','G-ABCD1234')</script>`;
const GTM = `<script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-ABC123');</script><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-ABC123"></iframe></noscript>`;
const CLARITY = `<script>(function(c,l,a,r,i,t,y){t.src="https://www.clarity.ms/tag/"+i;})(window,document,"clarity","script","abcd1234ef");</script>`;

describe("detección de etiquetas en el HTML", () => {
  it("encuentra GA4, GTM y Clarity en scripts e iframes", () => {
    const d = detectTags(`<html>${GA4}${GTM}${CLARITY}</html>`);
    expect(d.ga4).toEqual({ present: true, ids: ["G-ABCD1234"] });
    expect(d.gtm).toEqual({ present: true, ids: ["GTM-ABC123"] });
    expect(d.clarity).toEqual({ present: true, ids: ["abcd1234ef"] });
  });

  it("una página sin etiquetas no detecta nada", () => {
    const d = detectTags("<html><body><h1>Hola</h1></body></html>");
    expect([d.ga4.present, d.gtm.present, d.clarity.present]).toEqual([false, false, false]);
  });

  it("el texto visible o un comentario no cuentan como etiqueta instalada", () => {
    const d = detectTags("<p>Usa GTM-FAKE12 y G-FAKE1234 en tu web</p><!-- G-OTRO12345 -->");
    expect(d.gtm.present).toBe(false);
    expect(d.ga4.present).toBe(false);
  });

  it("acota la cantidad de identificadores", () => {
    const muchos = Array.from({ length: 30 }, (_, i) => `G-ABCD${String(1000 + i)}`).join(" ");
    expect(detectTags(`<script>${muchos}</script>`).ga4.ids.length).toBe(10);
  });
});
