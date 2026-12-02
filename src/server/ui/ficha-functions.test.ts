import { describe, expect, it } from "vitest";
import { estadoDeWeb } from "./ficha-functions";

describe("estadoDeWeb", () => {
  it("sin fuentes de métricas no hay estado que mostrar", () => {
    expect(estadoDeWeb([])).toBe("sin_fuentes");
  });

  it("devuelve el peor estado entre las fuentes", () => {
    expect(estadoDeWeb(["al_dia", "al_dia"])).toBe("al_dia");
    expect(estadoDeWeb(["al_dia", "desfasado"])).toBe("desfasado");
    expect(estadoDeWeb(["desfasado", "error", "al_dia"])).toBe("error");
    expect(estadoDeWeb(["error", "desconectada", "sin_datos"])).toBe("desconectada");
  });
});
