import { describe, expect, it } from "vitest";
import { evaluateRegistration, isSocialPath } from "./registration";

const base = { closed: false, adminEmail: "admin@example.com", email: "admin@example.com", emailVerified: false, viaSocial: false };

describe("decisión de alta", () => {
  it("admite el correo del administrador sin distinguir mayúsculas", () => {
    expect(evaluateRegistration(base)).toEqual({ allow: true });
    expect(evaluateRegistration({ ...base, email: "ADMIN@Example.COM" })).toEqual({ allow: true });
  });

  it("rechaza cualquier otro correo", () => {
    const decision = evaluateRegistration({ ...base, email: "otra@example.com" });
    expect(decision).toMatchObject({ allow: false, reason: "correo-no-autorizado" });
  });

  it("rechaza el alta cuando el registro ya está cerrado, aunque sea el administrador", () => {
    expect(evaluateRegistration({ ...base, closed: true })).toMatchObject({ allow: false, reason: "registro-cerrado" });
    expect(evaluateRegistration({ ...base, closed: true, viaSocial: true, emailVerified: true })).toMatchObject({ allow: false, reason: "registro-cerrado" });
  });

  it("por Google exige correo verificado", () => {
    expect(evaluateRegistration({ ...base, viaSocial: true, emailVerified: false })).toMatchObject({ allow: false, reason: "correo-sin-verificar" });
    expect(evaluateRegistration({ ...base, viaSocial: true, emailVerified: true })).toEqual({ allow: true });
  });

  it("identifica las rutas de proveedor externo", () => {
    expect(isSocialPath("/callback/google")).toBe(true);
    expect(isSocialPath("/sign-in/social")).toBe(true);
    expect(isSocialPath("/sign-up/email")).toBe(false);
    expect(isSocialPath(undefined)).toBe(false);
  });
});
