import { describe, expect, it } from "vitest";
import { analyzeBrowserResult } from "./browser-findings";
import type { BrowserOutput } from "./browser-protocol";
import type { ExpectedTags } from "./checker";
import { detectTags } from "./detect";

const vacio = { fired: false, ids: [], consentDenied: false };
const salida = (tags: Partial<BrowserOutput["tags"]>, banner = false): BrowserOutput => ({
  ok: true,
  finalStatus: 200,
  durationMs: 1,
  consentBanner: banner,
  blockedRequests: 0,
  tags: { ga4: vacio, gtm: vacio, clarity: vacio, ...tags },
});
const conGa4 = detectTags(`<script>gtag('config','G-ABCD1234')</script>`);
const sinEsperar = { expected: { ga4: false, gtm: false, clarity: false } } as unknown as ExpectedTags;

describe("hallazgos del navegador", () => {
  it("dispara: informativo", () => {
    const h = analyzeBrowserResult(salida({ ga4: { fired: true, ids: ["G-ABCD1234"], consentDenied: false } }), conGa4, sinEsperar);
    expect(h.map((x) => x.codigo)).toEqual(["etiqueta_dispara"]);
  });
  it("dispara con consentimiento reducido: informativo, no grave", () => {
    const h = analyzeBrowserResult(salida({ ga4: { fired: true, ids: [], consentDenied: true } }), conGa4, sinEsperar);
    expect(h[0]).toMatchObject({ codigo: "etiqueta_consentimiento_reducido", gravedad: "info" });
  });
  it("no dispara con aviso de consentimiento: informativo; sin aviso: alto", () => {
    expect(analyzeBrowserResult(salida({}, true), conGa4, sinEsperar)[0]).toMatchObject({ codigo: "etiqueta_no_dispara_por_consentimiento", gravedad: "info" });
    expect(analyzeBrowserResult(salida({}), conGa4, sinEsperar)[0]).toMatchObject({ codigo: "etiqueta_no_dispara", gravedad: "alto" });
  });
  it("una etiqueta ni instalada ni esperada no genera nada", () => {
    expect(analyzeBrowserResult(salida({}), detectTags("<html></html>"), sinEsperar)).toEqual([]);
  });
});
