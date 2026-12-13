import { describe, expect, it } from "vitest";
import { ConsumoSuperaTopeError, mapUiError } from "./ui-errors";

describe("encender una función que supera el tope", () => {
  it("se rechaza como validación con las cifras y sin tratarse como fallo", () => {
    const { error, nivel } = mapUiError(new ConsumoSuperaTopeError(52.5, 40));
    expect(nivel).toBe("warn");
    expect(error.code).toBe("validacion");
    expect(error.message).toContain("tope");
  });
});
