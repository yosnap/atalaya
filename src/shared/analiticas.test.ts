import { describe, expect, it } from "vitest";
import { busquedaAnaliticasSchema, construirDesgloses, construirSeries, rangosDePeriodo, type FilaMetrica } from "./analiticas";

const fila = (metric: string, date: string, value: number, dimensionKey = "", dimensionValue = ""): FilaMetrica => ({ metric, date, value, dimensionKey, dimensionValue });

describe("busquedaAnaliticasSchema", () => {
  it("acepta los valores válidos", () => {
    expect(busquedaAnaliticasSchema.parse({ periodo: "7d", fuente: "search-console", comparar: "si" })).toEqual({ periodo: "7d", fuente: "search-console", comparar: "si" });
  });

  it("un valor inválido cae al valor por defecto (sin definir) sin error", () => {
    expect(busquedaAnaliticasSchema.parse({ periodo: "1y", fuente: "search_console", comparar: "quizas" })).toEqual({});
    expect(busquedaAnaliticasSchema.parse({ periodo: ["7d"], fuente: 3 })).toEqual({});
  });
});

describe("rangosDePeriodo", () => {
  it("el periodo anterior son los mismos días justo antes", () => {
    expect(rangosDePeriodo("2026-11-30", "7d")).toEqual({ dias: 7, desde: "2026-11-24", hasta: "2026-11-30", anteriorDesde: "2026-11-17", anteriorHasta: "2026-11-23" });
  });
});

describe("construirSeries", () => {
  const filas = [fila("sesiones", "2026-11-30", 10), fila("sesiones", "2026-11-28", 4), fila("sesiones", "2026-11-23", 6), fila("sesiones", "2026-11-30", 99, "pagina", "/")];

  it("un punto por día, sin dato donde falta, y solo el total sin dimensión", () => {
    const [s] = construirSeries(filas, "ga4", "7d", "2026-11-30", false);
    expect(s?.actual).toHaveLength(7);
    expect(s?.actual.at(-1)).toEqual({ dia: "2026-11-30", valor: 10 });
    expect(s?.actual.find((p) => p.dia === "2026-11-29")?.valor).toBeNull();
    expect(s?.anterior).toBeNull();
  });

  it("el periodo anterior se desplaza a los días del actual", () => {
    const [s] = construirSeries(filas, "ga4", "7d", "2026-11-30", true);
    expect(s?.anterior?.find((p) => p.dia === "2026-11-30")?.valor).toBe(6);
  });

  it("omite las métricas sin ningún dato y escala el CTR a porcentaje", () => {
    const series = construirSeries([fila("ctr", "2026-11-30", 0.035)], "search_console", "7d", "2026-11-30", false);
    expect(series.map((s) => s.metric)).toEqual(["ctr"]);
    expect(series[0]?.actual.at(-1)?.valor).toBeCloseTo(3.5);
  });
});

describe("construirDesgloses", () => {
  it("suma el periodo por valor, ordena por la métrica principal y deja fuera lo no aditivo", () => {
    const filas = [
      fila("sesiones", "2026-11-29", 3, "dispositivo", "móvil"),
      fila("sesiones", "2026-11-30", 4, "dispositivo", "móvil"),
      fila("sesiones", "2026-11-30", 20, "dispositivo", "escritorio"),
      fila("usuarios", "2026-11-30", 50, "dispositivo", "escritorio"),
      fila("sesiones", "2026-10-01", 500, "dispositivo", "tableta"),
    ];
    const [d] = construirDesgloses(filas, "ga4", "2026-11-01", "2026-11-30");
    expect(d?.etiqueta).toBe("Dispositivo");
    expect(d?.columnas.map((c) => c.metric)).toEqual(["sesiones"]);
    expect(d?.filas.map((f) => [f.valor, f.valores.sesiones])).toEqual([["escritorio", 20], ["móvil", 7]]);
  });
});
