import { describe, expect, it } from "vitest";
import { isSocialPath, rejectionReason } from "./registration";

describe("rechazo de alta por la web", () => {
  it("identifica las rutas de proveedor externo", () => {
    expect(isSocialPath("/callback/google")).toBe(true);
    expect(isSocialPath("/sign-in/social")).toBe(true);
    expect(isSocialPath("/sign-up/email")).toBe(false);
    expect(isSocialPath(undefined)).toBe(false);
  });

  it("elige el motivo según cómo llega el alta", () => {
    expect(rejectionReason("/sign-up/email")).toBe("alta-web-cerrada");
    expect(rejectionReason(undefined)).toBe("alta-web-cerrada");
    expect(rejectionReason("/callback/google")).toBe("alta-google-cerrada");
  });
});
