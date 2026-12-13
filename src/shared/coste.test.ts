import { describe, expect, it } from "vitest";
import { formatearCoste, TIPO_CAMBIO_POR_DEFECTO } from "./coste";
import { tipoCambioSchema } from "./seo";

describe("formatearCoste", () => {
  it("usa dos decimales y la tasa por defecto", () => {
    expect(formatearCoste(4)).toEqual({ usd: "4,00 USD", eur: "≈ 3,68 €", texto: "4,00 USD (≈ 3,68 €)" });
    expect(TIPO_CAMBIO_POR_DEFECTO).toBe(0.92);
  });
  it("con tasa 1,00 el euro coincide con el dólar", () => {
    expect(formatearCoste(12.5, 1).eur).toBe("≈ 12,50 €");
  });
  it("por debajo de 0,10 USD enseña cuatro decimales", () => {
    expect(formatearCoste(0.0048, 0.92).texto).toBe("0,0048 USD (≈ 0,0044 €)");
    expect(formatearCoste(0).usd).toBe("0,00 USD");
  });
  it("separa los miles con el formato de España", () => {
    expect(formatearCoste(12345.5, 1).usd).toBe("12.345,50 USD");
  });
});

describe("tipoCambioSchema", () => {
  it("acepta coma decimal y hasta cuatro decimales", () => {
    expect(tipoCambioSchema.parse("0,92")).toBe(0.92);
    expect(tipoCambioSchema.parse(0.9234)).toBe(0.9234);
  });
  it("rechaza vacíos, no positivos, fuera de rango y con demasiados decimales", () => {
    for (const malo of ["", "abc", 0, -1, "0,05", 11, "0,92345"]) expect(tipoCambioSchema.safeParse(malo).success, String(malo)).toBe(false);
  });
});
