import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CredentialCipherError,
  decryptCredentials,
  encryptCredentials,
  keyVersionOf,
  reencryptCredentials,
  type CredentialContext,
} from "./credential-cipher";
import { Keyring } from "./keyring";

const llavero = (versiones: number[], activa: number) =>
  new Keyring(new Map(versiones.map((version) => [version, randomBytes(32)])), activa);

const contexto: CredentialContext = {
  tipo: "conexion",
  workspaceId: "espacio-1",
  siteId: "11111111-1111-4111-8111-111111111111",
  connectionId: "22222222-2222-4222-8222-222222222222",
};
const SECRETO = '{"token":"valor-de-prueba-123"}';

describe("cifrado de credenciales", () => {
  it("cifra y descifra con el formato v<versión>:<nonce>:<texto>:<tag>", () => {
    const claves = llavero([1], 1);
    const sellado = encryptCredentials(SECRETO, contexto, claves);
    expect(sellado).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(sellado).not.toContain("valor-de-prueba");
    expect(decryptCredentials(sellado, contexto, claves)).toBe(SECRETO);
  });

  it("usa un nonce aleatorio de 96 bits distinto en cada cifrado", () => {
    const claves = llavero([1], 1);
    const nonces = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const [, nonce] = encryptCredentials(SECRETO, contexto, claves).split(":");
      expect(Buffer.from(nonce!, "base64url")).toHaveLength(12);
      nonces.add(nonce!);
    }
    expect(nonces.size).toBe(200);
  });

  it("no descifra un texto movido a otra conexión, otra web u otro espacio", () => {
    const claves = llavero([1], 1);
    const sellado = encryptCredentials(SECRETO, contexto, claves);
    for (const otro of [
      { ...contexto, connectionId: "33333333-3333-4333-8333-333333333333" },
      { ...contexto, siteId: "33333333-3333-4333-8333-333333333333" },
      { ...contexto, workspaceId: "espacio-2" },
    ]) {
      expect(() => decryptCredentials(sellado, otro, claves)).toThrow(CredentialCipherError);
    }
  });

  it("el contexto de cuenta tiene su propio AAD y no intercambia con el de conexión", () => {
    const claves = llavero([1], 1);
    const cuenta: CredentialContext = { tipo: "cuenta", workspaceId: "espacio-1", accountId: "44444444-4444-4444-8444-444444444444" };
    const selladoCuenta = encryptCredentials(SECRETO, cuenta, claves);
    expect(decryptCredentials(selladoCuenta, cuenta, claves)).toBe(SECRETO);
    // Un valor de conexión no se acepta como cuenta, ni al revés, aunque coincidan los identificadores.
    const selladoConexion = encryptCredentials(SECRETO, contexto, claves);
    expect(() => decryptCredentials(selladoConexion, cuenta, claves)).toThrow(CredentialCipherError);
    expect(() => decryptCredentials(selladoCuenta, contexto, claves)).toThrow(CredentialCipherError);
    expect(() => decryptCredentials(selladoCuenta, { ...cuenta, workspaceId: "espacio-2" }, claves)).toThrow(CredentialCipherError);
    expect(() => decryptCredentials(selladoCuenta, { ...cuenta, accountId: contexto.tipo === "conexion" ? contexto.connectionId : "" }, claves)).toThrow(
      CredentialCipherError,
    );
  });

  it("detecta que el texto cifrado o la etiqueta se han alterado", () => {
    const claves = llavero([1], 1);
    const [version, nonce, cifrado, tag] = encryptCredentials(SECRETO, contexto, claves).split(":");
    const alterado = Buffer.from(cifrado!, "base64url");
    alterado[0] = alterado[0]! ^ 1;
    expect(() => decryptCredentials(`${version}:${nonce}:${alterado.toString("base64url")}:${tag}`, contexto, claves)).toThrow(
      CredentialCipherError,
    );
  });

  it("rechaza formatos inválidos y claves ausentes sin revelar el contenido", () => {
    const claves = llavero([1], 1);
    expect(() => decryptCredentials("texto en claro", contexto, claves)).toThrow(CredentialCipherError);
    const sellado = encryptCredentials(SECRETO, contexto, claves);
    expect(() => decryptCredentials(sellado, contexto, llavero([2], 2))).toThrow(/versión 1/);
    try {
      decryptCredentials(sellado, { ...contexto, workspaceId: "otro" }, claves);
    } catch (error) {
      expect((error as Error).message).not.toContain(SECRETO);
      expect((error as Error).message).not.toContain(sellado);
    }
  });

  it("el llavero no deja la clave al serializarlo", () => {
    const claves = llavero([1], 1);
    expect(JSON.stringify(claves)).toBe('{"activeVersion":1}');
  });

  it("rechaza llaveros con claves que no miden 32 bytes o sin la versión activa", () => {
    expect(() => new Keyring(new Map([[1, randomBytes(16)]]), 1)).toThrow();
    expect(() => new Keyring(new Map([[1, randomBytes(32)]]), 2)).toThrow();
  });
});

describe("rotación de claves", () => {
  it("re-cifra con la clave activa y conserva el contenido", () => {
    const antes = new Map([[1, randomBytes(32)]]);
    const viejo = encryptCredentials(SECRETO, contexto, new Keyring(antes, 1));
    expect(keyVersionOf(viejo)).toBe(1);

    const rotado = new Keyring(new Map([...antes, [2, randomBytes(32)]]), 2);
    const nuevo = reencryptCredentials(viejo, contexto, rotado);
    expect(keyVersionOf(nuevo)).toBe(2);
    expect(decryptCredentials(nuevo, contexto, rotado)).toBe(SECRETO);
    // Un llavero sin la versión 1 ya puede descifrar lo re-cifrado.
    const soloNueva = new Keyring(new Map([[2, rotado.get(2)!]]), 2);
    expect(decryptCredentials(nuevo, contexto, soloNueva)).toBe(SECRETO);
  });

  it("es idempotente: lo que ya usa la clave activa no cambia", () => {
    const claves = llavero([1, 2], 2);
    const sellado = encryptCredentials(SECRETO, contexto, claves);
    expect(reencryptCredentials(sellado, contexto, claves)).toBe(sellado);
  });
});
