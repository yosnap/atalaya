import { afterAll, describe, expect, it } from "vitest";
import { buildApiDeps, SECURE_ORIGIN, uniqueIp } from "../api/test/helpers";
import { closeDatabasesAfterAll } from "./test/helpers";
import { handleAuthRequest, isLimitedAuthPath } from "./auth-endpoint";

afterAll(closeDatabasesAfterAll);

const ok = async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
const login = () =>
  new Request(`${SECURE_ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SECURE_ORIGIN },
    body: JSON.stringify({ email: "a@b.es", password: "x" }),
  });

function endpoint() {
  const { deps, clock, lines } = buildApiDeps();
  return { clock, lines, call: (r: Request, peer: string) => handleAuthRequest(r, { config: deps.config, limiter: deps.limiter, handler: ok, logger: deps.logger }, peer) };
}

describe("rutas de Better Auth", () => {
  it("clasifica las rutas que abren sesión o crean usuarios", () => {
    expect(isLimitedAuthPath("/api/auth/sign-in/email")).toBe(true);
    expect(isLimitedAuthPath("/api/auth/sign-up/email")).toBe(true);
    expect(isLimitedAuthPath("/api/auth/callback/google")).toBe(true);
    expect(isLimitedAuthPath("/api/auth/get-session")).toBe(false);
  });

  it("5 por minuto por IP: la sexta da 429 con Retry-After y la ventana siguiente reabre", async () => {
    const { call, clock } = endpoint();
    const ip = uniqueIp();
    for (let i = 0; i < 5; i += 1) expect((await call(login(), ip)).status).toBe(200);
    const r = await call(login(), ip);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    clock.advance(61);
    expect((await call(login(), ip)).status).toBe(200);
  });

  it("20 por hora por IP aunque se respete el minuto", async () => {
    const { call, clock } = endpoint();
    const ip = uniqueIp();
    for (let i = 0; i < 20; i += 1) {
      expect((await call(login(), ip)).status).toBe(200);
      if (i % 5 === 4) clock.advance(61);
    }
    const r = await call(login(), ip);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(60);
  });

  it("otra IP no comparte contador y get-session no se limita", async () => {
    const { call } = endpoint();
    const a = uniqueIp();
    for (let i = 0; i < 6; i += 1) await call(login(), a);
    expect((await call(login(), uniqueIp())).status).toBe(200);
    const sesion = new Request(`${SECURE_ORIGIN}/api/auth/get-session`);
    for (let i = 0; i < 10; i += 1) expect((await call(sesion, a)).status).toBe(200);
  });

  it("aplica HTTPS, Origin y tamaño de cuerpo", async () => {
    const { call } = endpoint();
    const http = new Request("http://atalaya.test/api/auth/sign-in/email", { method: "POST", body: "{}" });
    expect((await call(http, "198.51.100.9")).status).toBe(400);
    const malo = new Request(`${SECURE_ORIGIN}/api/auth/sign-in/email`, { method: "POST", headers: { origin: "https://malo.test" }, body: "{}" });
    expect((await call(malo, uniqueIp())).status).toBe(403);
    const grande = new Request(`${SECURE_ORIGIN}/api/auth/sign-in/email`, { method: "POST", headers: { origin: SECURE_ORIGIN }, body: "x".repeat(5000) });
    expect((await call(grande, uniqueIp())).status).toBe(413);
  });
});
