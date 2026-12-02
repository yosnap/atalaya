import { describe, expect, it } from "vitest";
import { fromMicros, parseRate, ratio, toEur, toMicros } from "./decimal";
import { summarizeKpis, type CampaignDayFigure } from "./kpis";

const fila = (parcial: Partial<CampaignDayFigure>): CampaignDayFigure => ({ platform: "meta_ads", currency: "EUR", date: "2026-12-01", gasto: 0, impresiones: 0, clics: 0, conversiones: 0, valorConversiones: 0, ...parcial });
const sinTipos = () => undefined;

describe("aritmética decimal", () => {
  it("suma sin los errores de coma flotante", () => {
    expect(fromMicros(toMicros(0.1) + toMicros(0.2))).toBe(0.3);
  });
  it("un cociente sin denominador es null, nunca 0", () => {
    expect(ratio(5n, 0n)).toBeNull();
  });
  it("convierte con el tipo del día y redondea al medio", () => {
    // 10 USD con 1,25 USD por EUR son 8 EUR.
    expect(fromMicros(toEur(toMicros(10), parseRate("1.25")))).toBe(8);
  });
});

describe("KPIs de campañas", () => {
  it("calcula CTR, CPC, CPA y ROAS", () => {
    const r = summarizeKpis([fila({ gasto: 100, impresiones: 10_000, clics: 200, conversiones: 5, valorConversiones: 400 })], sinTipos).eur.kpis;
    expect(r).toMatchObject({ spend: 100, impressions: 10_000, clicks: 200, ctr: 2, cpc: 0.5, conversions: 5, cpa: 20, roas: 4 });
  });

  it("con división por cero los ratios son null y no 0", () => {
    const r = summarizeKpis([fila({ gasto: 50, impresiones: 0, clics: 0, conversiones: 0 })], sinTipos).eur.kpis;
    expect(r.ctr).toBeNull();
    expect(r.cpc).toBeNull();
    expect(r.cpa).toBeNull();
    expect(r.spend).toBe(50);
    const sinGasto = summarizeKpis([fila({ gasto: 0, valorConversiones: 10 })], sinTipos).eur.kpis;
    expect(sinGasto.roas).toBeNull();
  });

  it("suma dos monedas en euros con el tipo de cada día", () => {
    const tipos = (dia: string, moneda: string) => (moneda === "USD" ? { "2026-12-01": "1.25", "2026-12-02": "1.00" }[dia] : undefined);
    const r = summarizeKpis(
      [
        fila({ gasto: 100, clics: 10, conversiones: 2 }),
        fila({ platform: "tiktok_ads", currency: "USD", date: "2026-12-01", gasto: 25, clics: 10, conversiones: 2 }),
        fila({ platform: "tiktok_ads", currency: "USD", date: "2026-12-02", gasto: 30, clics: 10, conversiones: 2 }),
      ],
      tipos,
    );
    // 100 EUR + 25/1,25 EUR + 30/1,00 EUR
    expect(r.eur.kpis.spend).toBe(150);
    expect(r.eur.kpis.cpa).toBe(25);
    expect(r.eur.unconverted).toEqual([]);
    expect(r.byCurrency.map((m) => [m.currency, m.kpis.spend])).toEqual([["EUR", 100], ["USD", 55]]);
  });

  it("lo que no tiene tipo queda sin convertir, no se suma y se avisa", () => {
    const tipos = (dia: string) => (dia === "2026-12-01" ? "2" : undefined);
    const r = summarizeKpis(
      [fila({ gasto: 10 }), fila({ currency: "USD", date: "2026-12-01", gasto: 20 }), fila({ currency: "USD", date: "2026-12-02", gasto: 40 })],
      tipos,
    );
    expect(r.eur.kpis.spend).toBe(20);
    expect(r.eur.unconverted).toEqual([{ currency: "USD", days: ["2026-12-02"], originalSpend: 40 }]);
    expect(r.warnings).toHaveLength(1);
    // El importe original sigue visible por moneda.
    expect(r.byCurrency.find((m) => m.currency === "USD")!.kpis.spend).toBe(60);
  });

  it("un día sin tipo propio usa el último publicado y lo marca con la fecha del tipo", () => {
    const tipos = (dia: string) => (dia === "2026-11-29" ? { rate: "2", rateDate: "2026-11-27" } : { rate: "4", rateDate: dia });
    const r = summarizeKpis([fila({ currency: "USD", date: "2026-11-29", gasto: 20 }), fila({ currency: "USD", date: "2026-11-30", gasto: 20 })], tipos);
    expect(r.eur.kpis.spend).toBe(15);
    expect(r.eur.carriedRates).toEqual([{ currency: "USD", days: ["2026-11-29"], rateDate: "2026-11-27" }]);
    expect(r.warnings[0]).toContain("Tipo del 2026-11-27");
  });
});
