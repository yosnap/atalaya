import { describe, expect, it } from "vitest";
import { acceptanceInputSchema, invitationEmailSchema, invitationInputSchema } from "./invitation-schema";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password";

describe("invitationEmailSchema", () => {
  it("recorta y pasa el correo a minúsculas", () => {
    expect(invitationEmailSchema.parse("  Nova@Empresa.COM ")).toBe("nova@empresa.com");
  });

  it("rechaza lo que no es un correo", () => {
    expect(invitationEmailSchema.safeParse("").success).toBe(false);
    expect(invitationEmailSchema.safeParse("sin-arroba").success).toBe(false);
    expect(invitationEmailSchema.safeParse("doble@@empresa.com").success).toBe(false);
  });
});

describe("invitationInputSchema", () => {
  it("exige al menos un permiso válido de la lista cerrada", () => {
    const base = { email: "nova@empresa.com" };
    expect(invitationInputSchema.parse({ ...base, permisos: ["informes"] }).permisos).toEqual(["informes"]);
    expect(invitationInputSchema.safeParse({ ...base, permisos: [] }).success).toBe(false);
    expect(invitationInputSchema.safeParse({ ...base, permisos: ["escribir"] }).success).toBe(false);
  });
});

describe("acceptanceInputSchema", () => {
  it("aplica la misma política de contraseñas que el servidor", () => {
    const corta = "x".repeat(MIN_PASSWORD_LENGTH - 1);
    const larga = "x".repeat(MAX_PASSWORD_LENGTH + 1);
    const base = { token: "abc", nombre: "Nova" };
    expect(acceptanceInputSchema.safeParse({ ...base, password: corta }).success).toBe(false);
    expect(acceptanceInputSchema.safeParse({ ...base, password: larga }).success).toBe(false);
    expect(acceptanceInputSchema.safeParse({ ...base, password: "x".repeat(MIN_PASSWORD_LENGTH) }).success).toBe(true);
    // Nombre vacío o token ausente también se rechazan.
    expect(acceptanceInputSchema.safeParse({ ...base, nombre: "", password: "x".repeat(MIN_PASSWORD_LENGTH) }).success).toBe(false);
    expect(acceptanceInputSchema.safeParse({ token: "", nombre: "Nova", password: "x".repeat(MIN_PASSWORD_LENGTH) }).success).toBe(false);
  });
});