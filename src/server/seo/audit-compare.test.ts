import { describe, expect, it } from "vitest";
import { compararConteos, construirComparativa, totalCriticos } from "./audit-compare";

describe("comparativa entre rastreos", () => {
  it("el delta es exactamente la diferencia entre los recuentos de las dos auditorías", () => {
    const reglas = compararConteos(
      [{ checkCode: "no_title", count: 7 }, { checkCode: "is_4xx_code", count: 2 }, { checkCode: "no_description", count: 3 }],
      [{ checkCode: "no_title", count: 4 }, { checkCode: "is_4xx_code", count: 5 }, { checkCode: "broken_links", count: 1 }],
    );
    const por = Object.fromEntries(reglas.map((r) => [r.code, r]));
    expect(por.no_title).toMatchObject({ actual: 7, anterior: 4, delta: 3, filtro: "titulo-faltante" });
    expect(por.is_4xx_code).toMatchObject({ actual: 2, anterior: 5, delta: -3 });
    expect(por.no_description).toMatchObject({ actual: 3, anterior: 0, delta: 3 });
    expect(por.broken_links).toMatchObject({ actual: 0, anterior: 1, delta: -1, filtro: null });
    expect(reglas[0]?.severidad).toBe("critica");
  });

  it("sin rastreo anterior no hay delta ni ceros inventados", () => {
    const reglas = compararConteos([{ checkCode: "no_title", count: 2 }], null);
    expect(reglas).toHaveLength(1);
    expect(reglas[0]).toMatchObject({ anterior: null, delta: null });
  });

  it("un anterior sin recuentos guardados cuenta como sin comparativa", () => {
    const c = construirComparativa("a2", "a1", [{ checkCode: "no_title", count: 2 }], []);
    expect(c.comparable).toBe(false);
    expect(c.anteriorId).toBeNull();
    expect(c.reglas[0]?.delta).toBeNull();
    expect(construirComparativa("a2", null, [], []).comparable).toBe(false);
  });

  it("ignora códigos desconocidos y suma críticos", () => {
    const reglas = compararConteos([{ checkCode: "inventado", count: 9 }, { checkCode: "is_5xx_code", count: 2 }, { checkCode: "is_4xx_code", count: 3 }], null);
    expect(reglas.map((r) => r.code).sort()).toEqual(["is_4xx_code", "is_5xx_code"]);
    expect(totalCriticos(reglas)).toBe(5);
  });
});
