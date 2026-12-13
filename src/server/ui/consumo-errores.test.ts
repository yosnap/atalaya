import { describe, expect, it } from "vitest";
import { FeatureDisabledError } from "../seo/feature-disabled";
import { ConsumoSuperaTopeError, mapUiError } from "./ui-errors";

describe("encender una función que supera el tope", () => {
  it("se rechaza como validación con las cifras y sin tratarse como fallo", () => {
    const { error, nivel } = mapUiError(new ConsumoSuperaTopeError(52.5, 40));
    expect(nivel).toBe("warn");
    expect(error.code).toBe("validacion");
    expect(error.message).toContain("tope");
  });
});

describe("gastar con la función apagada", () => {
  it("se traduce a una respuesta controlada de validación, no a un 500", () => {
    const { error, nivel } = mapUiError(new FeatureDisabledError("backlinks", "web-1"));
    expect(nivel).toBe("warn");
    expect(error.code).toBe("validacion");
    expect(error.message).toContain("apagada");
  });
});
