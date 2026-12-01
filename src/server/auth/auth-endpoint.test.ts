import { afterAll, describe, expect, it } from "vitest";
import { buildApiDeps, SECURE_ORIGIN, uniqueIp } from "../api/test/helpers";
import { closeDatabasesAfterAll } from "./test/helpers";
import { handleAuthRequest, isCanonicalAuthPath, isLimitedAuthPath } from "./auth-endpoint";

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

  it("rechaza el alta por contraseña con el formato de error único, la registra y no llega a Better Auth", async () => {
    const { deps, lines } = buildApiDeps();
    let llamadas = 0;
    const handler = async () => {
      llamadas += 1;
      return ok();
    };
    const alta = (email: string) =>
      new Request(`${SECURE_ORIGIN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: SECURE_ORIGIN },
        body: JSON.stringify({ email, password: "contrasena-secreta-larga", name: "X" }),
      });
    for (const email of ["admin@example.com", "otra@example.com"]) {
      const respuesta = await handleAuthRequest(alta(email), { config: deps.config, limiter: deps.limiter, handler, logger: deps.logger }, uniqueIp());
      expect(respuesta.status).toBe(403);
      expect(await respuesta.json()).toMatchObject({ error: { code: "alta_cerrada", message: expect.stringContaining("auth:create-admin") } });
    }
    expect(llamadas).toBe(0);
    const registro = lines().join("");
    expect(registro).toContain("alta_cerrada");
    expect(registro).not.toContain("admin@example.com");
    expect(registro).not.toContain("contrasena-secreta-larga");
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

  it.each([
    "/api/auth//sign-in/email",
    "/api/auth/sign-in//email",
    "/api/auth/sign-in/email/",
    "/api/auth/Sign-In/email",
    "/api/auth/sign%2din/email",
    "/api/auth/%73ign-in/email",
    "/api/auth/sign-in%2Femail",
    "/api/auth/sign-in/./email",
    "/api/auth/./sign-in/email",
    "/api/auth/sign-in/%2e%2e/sign-in/email",
    "//api/auth/sign-in/email",
  ])("rechaza con 404 la ruta no canónica %s sin llegar a Better Auth ni consumir el límite", async (ruta) => {
    const { call } = endpoint();
    const ip = uniqueIp();
    const variante = () =>
      new Request(`${SECURE_ORIGIN}${ruta}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: SECURE_ORIGIN },
        body: "{}",
      });
    // Una URL normalizada por el analizador (`..`, `.`) acaba en la ruta canónica y se limita igual.
    const pathname = new URL(variante().url).pathname;
    for (let i = 0; i < 5; i += 1) {
      const respuesta = await call(variante(), ip);
      if (isCanonicalAuthPath(pathname)) expect(respuesta.status).toBe(200);
      else expect(respuesta.status).toBe(404);
    }
    if (isCanonicalAuthPath(pathname)) expect((await call(variante(), ip)).status).toBe(429);
    else expect((await call(login(), ip)).status).toBe(200);
  });

  it("acepta como canónicas las rutas reales de Better Auth", () => {
    for (const ruta of ["/api/auth/sign-in/email", "/api/auth/sign-up/email", "/api/auth/callback/google", "/api/auth/get-session", "/api/auth/sign-out"]) {
      expect(isCanonicalAuthPath(ruta)).toBe(true);
    }
  });
});
