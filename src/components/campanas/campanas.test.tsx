import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { CruceGa4 } from "./cruce-ga4";
import { formatearDinero, formatearEuros, formatearRoas } from "./formato";
import { KpisResumen } from "./kpis-resumen";

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

const kpis = { spend: 120, impressions: 1000, clicks: 50, ctr: 5, cpc: 2.4, conversions: 0, cpa: null, conversionValue: 0, roas: null };

describe("formato de campañas", () => {
  it("un valor sin denominador sale como sin dato y no como cero", () => {
    expect(formatearRoas(null)).toBe("Sin dato");
    expect(formatearEuros(null)).toBe("Sin dato");
  });
  it("el euro sin tipo de cambio se marca como sin convertir", () => {
    expect(formatearEuros(null, true)).toBe("Sin convertir");
    expect(formatearDinero(10, "EUR")).toContain("10,00");
  });
});

describe("KpisResumen", () => {
  it("avisa del gasto sin convertir y de la ausencia de CPA sin conversiones", async () => {
    const html = await aTexto(<KpisResumen kpis={kpis} sinConvertir={[{ currency: "USD", days: ["2026-11-30"] }]} avisos={[]} />);
    expect(html).toContain("Hay gasto sin convertir");
    expect(html).toContain("USD");
    expect(html).toContain("Sin conversiones: no hay CPA");
  });
  it("sin gasto sin convertir no muestra el aviso", async () => {
    expect(await aTexto(<KpisResumen kpis={kpis} sinConvertir={[]} avisos={[]} />)).not.toContain("Hay gasto sin convertir");
  });
});

describe("CruceGa4", () => {
  it("enseña aparte el tráfico que no casa", async () => {
    const t = { source: "google", medium: "cpc", campaign: "x", sessions: 3, conversions: 1, revenue: 0 };
    const html = await aTexto(<CruceGa4 cruce={{ ga4Active: true, matched: [], unmatched: { datosExternos: [t] }, warnings: [] }} />);
    expect(html).toContain("Sin cruzar");
    expect(html).toContain("cpc");
  });
});
