import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, hashesMatch, isWellFormedApiKey } from "./api-key-format";

describe("formato de la clave", () => {
  it("lleva el prefijo atl_ y 43 caracteres base64url de 32 bytes aleatorios", () => {
    const { key } = generateApiKey();
    expect(key).toMatch(/^atl_[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(key.slice(4), "base64url")).toHaveLength(32);
  });

  it("devuelve un prefijo visible de 8 caracteres y el SHA-256 de la clave", () => {
    const { key, prefix, hash } = generateApiKey();
    expect(prefix).toBe(key.slice(0, 8));
    expect(hash).toBe(hashApiKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("no repite claves", () => {
    const claves = new Set(Array.from({ length: 50 }, () => generateApiKey().key));
    expect(claves.size).toBe(50);
  });

  it("reconoce el formato válido y rechaza el mal formado", () => {
    expect(isWellFormedApiKey(generateApiKey().key)).toBe(true);
    for (const malo of ["", "atl_", "atl_corta", "xyz_" + "a".repeat(43), `atl_${"a".repeat(44)}`, `atl_${"!".repeat(43)}`]) {
      expect(isWellFormedApiKey(malo)).toBe(false);
    }
  });

  it("compara hashes en tiempo constante", () => {
    const a = hashApiKey("uno");
    expect(hashesMatch(a, hashApiKey("uno"))).toBe(true);
    expect(hashesMatch(a, hashApiKey("dos"))).toBe(false);
    expect(hashesMatch(a, "corto")).toBe(false);
  });
});
