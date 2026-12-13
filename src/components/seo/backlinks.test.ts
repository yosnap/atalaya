import { describe, expect, it } from "vitest";
import { mesesDelSelector, variacion } from "./backlinks";

describe("selector de meses y variación de backlinks", () => {
  it("el selector recorta a seis meses pero conserva el mes activo aunque sea antiguo", () => {
    const meses = ["2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05"];
    expect(mesesDelSelector(meses, "2026-11")).toEqual(meses.slice(0, 6));
    expect(mesesDelSelector(meses, "2026-05")).toEqual([...meses.slice(0, 6), "2026-05"]);
  });

  it("la variación dice el mes con el que compara cuando no es el anterior contiguo", () => {
    expect(variacion(110, 100, "2026-12", "2026-11")).toBe("+10 frente al mes anterior");
    expect(variacion(90, 100, "2026-12", "2026-09")).toContain("septiembre");
    expect(variacion(1, undefined, "2026-12", undefined)).toBeUndefined();
  });
});
