import { describe, expect, it } from "vitest";
import { ACCESS_MATRIX, SCOPES, checkScope, scopeListSchema } from "./scopes";

describe("alcances", () => {
  it("define los cinco alcances del producto", () => {
    expect([...SCOPES]).toEqual(["lectura", "escritura:nucleo", "escritura:seo", "escritura:campanas", "escritura:analiticas"]);
  });

  it("no hace que un alcance de escritura implique el de lectura", () => {
    expect(checkScope(["escritura:nucleo"], "lectura")).toEqual({ allowed: false, missing: "lectura" });
    expect(checkScope(["lectura"], "lectura")).toEqual({ allowed: true });
  });

  it("rechaza alcances desconocidos o una lista vacía", () => {
    expect(scopeListSchema.safeParse(["admin"]).success).toBe(false);
    expect(scopeListSchema.safeParse([]).success).toBe(false);
    expect(scopeListSchema.safeParse(["lectura", "escritura:seo"]).success).toBe(true);
  });

  it("la matriz solo usa alcances válidos", () => {
    for (const fila of ACCESS_MATRIX) expect(SCOPES).toContain(fila.scope);
  });
});
