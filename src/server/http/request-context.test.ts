import { describe, expect, it } from "vitest";
import { resolveRequestContext } from "./request-context";

const config = { trustedProxies: ["10.0.0.0/8"], trustedOrigins: [], production: false, maxBodyBytes: 1024 };
const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("contexto de petición", () => {
  it("loopback directo se acepta como no cifrado", () => {
    const c = resolveRequestContext(req("http://localhost/x"), config, "127.0.0.1");
    expect(c).toMatchObject({ secure: false, loopback: true });
  });

  it("X-Forwarded-Proto y X-Forwarded-For se ignoran desde un par no confiable", () => {
    const c = resolveRequestContext(req("http://a.test/x", { "x-forwarded-proto": "https", "x-forwarded-for": "1.2.3.4" }), config, "198.51.100.1");
    expect(c).toMatchObject({ secure: false, ip: "198.51.100.1", loopback: false });
  });

  it("desde un proxy de confianza cuentan y la IP es el primer salto no confiable desde la derecha", () => {
    const c = resolveRequestContext(req("http://a.test/x", { "x-forwarded-proto": "https", "x-forwarded-for": "9.9.9.9, 203.0.113.5, 10.0.0.2" }), config, "10.0.0.1");
    expect(c).toMatchObject({ secure: true, ip: "203.0.113.5" });
  });

  it("un proxy local que reenvía HTTP no cuenta como loopback", () => {
    const c = resolveRequestContext(req("http://a.test/x", { "x-forwarded-for": "203.0.113.5" }), { ...config, trustedProxies: ["127.0.0.1"] }, "127.0.0.1");
    expect(c.loopback).toBe(false);
  });
});
