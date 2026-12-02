import { describe, expect, it } from "vitest";
import { REDACTADO, crearDepurador } from "./redact";

const CANARIOS = [
  "Bearer abc123.def-456_ghi",
  "ya29.a0AfH6SMBcanarioGoogleAccess",
  "1//0gCanarioRefreshGoogle_abcdefghij",
  "GOCSPX-canarioSecretoCliente_12",
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJjbGFyaXR5In0.firmaCanario",
  "cfut_canarioTokenCloudflare123",
  'token":"abcdefghijABCDEFGHIJ0123456789_-abcdefgh',
];

describe("redacción de formatos de token", () => {
  const depurar = crearDepurador([]);
  it.each(CANARIOS)("redacta %s en texto, errores y objetos", (canario) => {
    const valor = canario.startsWith("token") ? canario.slice(canario.indexOf(":") + 2) : canario;
    const salida = JSON.stringify(depurar({ msg: `fallo con ${canario} fin`, err: new Error(`x ${canario}`) }));
    expect(salida).not.toContain(valor.replace("Bearer ", ""));
    expect(salida).toContain(REDACTADO);
  });
  it("redacta el secreto de TikTok en un cuerpo JSON y en una URL", () => {
    const salida = JSON.stringify(depurar({ cuerpo: '{"app_id":"1","secret":"valor-del-secreto-tiktok","auth_code":"x"}', url: "https://x.test/a?secret=otro-secreto-tiktok&b=1" }));
    expect(salida).not.toContain("valor-del-secreto-tiktok");
    expect(salida).not.toContain("otro-secreto-tiktok");
  });
  it("no toca texto normal", () => {
    expect(depurar("sincronización de GA4 completada, 30 filas")).toBe("sincronización de GA4 completada, 30 filas");
  });
});
