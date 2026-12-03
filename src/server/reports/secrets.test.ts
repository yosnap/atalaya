import { describe, expect, it } from "vitest";
import { Keyring } from "../crypto/keyring";
import { crearLogger } from "../logger";
import { crearDepurador, REDACTADO } from "../redact";
import { hashCode, hashToken, isWellFormedCode, newAccessCode, newLinkToken, normalizeCode, recipientHash, sameHash, verifyCode } from "./secrets";

const keyring = () => new Keyring(new Map([[1, Buffer.alloc(32, 7)]]), 1);

describe("secretos de informes", () => {
  it("el token tiene 256 bits en base64url y no se repite", () => {
    const a = newLinkToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newLinkToken()).not.toBe(a);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toContain(a);
  });

  it("el código tiene 6 cifras y se normaliza", () => {
    for (let i = 0; i < 200; i++) expect(newAccessCode()).toMatch(/^[0-9]{6}$/);
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(isWellFormedCode("12345")).toBe(false);
  });

  it("la huella del código depende del enlace y se verifica en tiempo constante", () => {
    const h = hashCode(keyring, "enlace-1", "123456");
    expect(hashCode(keyring, "enlace-2", "123456")).not.toBe(h);
    expect(verifyCode(keyring, "enlace-1", "123456", h)).toBe(true);
    expect(verifyCode(keyring, "enlace-1", "123457", h)).toBe(false);
    expect(verifyCode(keyring, "enlace-2", "123456", h)).toBe(false);
    expect(verifyCode(keyring, "enlace-1", "abc", h)).toBe(false);
    expect(verifyCode(keyring, "enlace-1", "123456", "zz")).toBe(false);
  });

  it("la huella del correo normaliza mayúsculas y espacios y no revela el correo", () => {
    const h = recipientHash(keyring, "Cliente@Ejemplo.com ");
    expect(sameHash(h, recipientHash(keyring, "cliente@ejemplo.com"))).toBe(true);
    expect(sameHash(h, recipientHash(keyring, "otro@ejemplo.com"))).toBe(false);
    expect(h).not.toContain("cliente");
  });

  it("la huella no cambia al rotar la clave activa", () => {
    const antes = recipientHash(keyring, "a@b.com");
    const rotado = () => new Keyring(new Map([[1, Buffer.alloc(32, 7)], [2, Buffer.alloc(32, 9)]]), 2);
    expect(recipientHash(rotado, "a@b.com")).toBe(antes);
  });
});

describe("canarios de informes en logs", () => {
  const token = newLinkToken();
  const depurar = crearDepurador([]);

  it("la ruta del informe nunca deja el token", () => {
    const salida = JSON.stringify(depurar({ msg: `GET /informe/${token}?paso=codigo`, err: new Error(`fallo en /informe/${token}`) }));
    expect(salida).not.toContain(token);
    expect(salida).toContain(`/informe/${REDACTADO}`);
  });

  it("redacta cookie, claves de Resend y de IA", () => {
    const canarios = ["re_canarioResend1234567890abcdef", "sk-ant-api03-canarioAnthropic123456", "sk-proj-canarioOpenAi1234567890abcd"];
    const salida = JSON.stringify(depurar({ cabecera: `atalaya_informe=${token}; Path=/informe`, texto: canarios.join(" ") }));
    for (const canario of [token, ...canarios]) expect(salida).not.toContain(canario);
  });

  it("el logger redacta código y correo por nombre de campo", () => {
    const lineas: string[] = [];
    const log = crearLogger({ level: "info", destino: { write: (l: string) => void lineas.push(l) } });
    log.info({ intento: { codigo: "482913", correo: "cliente@ejemplo.com", email: "x@y.com" } }, "prueba");
    const salida = lineas.join("");
    expect(salida).not.toContain("482913");
    expect(salida).not.toContain("cliente@ejemplo.com");
    expect(salida).not.toContain("x@y.com");
  });
});
