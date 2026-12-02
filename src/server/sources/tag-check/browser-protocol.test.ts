import { describe, expect, it } from "vitest";
import { buildHostResolverRules, isAllowedHost, wwwVariant } from "./browser-protocol";

describe("variante con o sin www.", () => {
  it("el salto entre el dominio y su www. se admite en los dos sentidos", () => {
    expect(wwwVariant("ejemplo.com")).toBe("www.ejemplo.com");
    expect(wwwVariant("www.ejemplo.com")).toBe("ejemplo.com");
    expect(isAllowedHost("www.ejemplo.com", "ejemplo.com")).toBe(true);
    expect(isAllowedHost("ejemplo.com", "www.ejemplo.com")).toBe(true);
  });

  it("cualquier otro host sigue sin admitirse", () => {
    expect(isAllowedHost("blog.ejemplo.com", "ejemplo.com")).toBe(false);
    expect(isAllowedHost("www.otro.com", "ejemplo.com")).toBe(false);
    expect(isAllowedHost("evil-ejemplo.com", "ejemplo.com")).toBe(false);
  });

  it("el resolutor fija la variante solo si su IP ya está validada", () => {
    expect(buildHostResolverRules("ejemplo.com", "203.0.113.7")).not.toContain("www.ejemplo.com");
    const reglas = buildHostResolverRules("ejemplo.com", "203.0.113.7", {}, "203.0.113.8");
    expect(reglas).toContain("MAP www.ejemplo.com 203.0.113.8");
    expect(reglas.endsWith("MAP * ~NOTFOUND")).toBe(true);
  });
});
