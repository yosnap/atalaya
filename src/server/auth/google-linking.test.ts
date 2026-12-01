import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, session, user } from "../db/schema/auth";
import { assertGoogleProfile, guardAccountLinking } from "./google-linking";
import { buildApiDeps, SECURE_ORIGIN, uniqueIp } from "../api/test/helpers";
import { handleAuthRequest } from "./auth-endpoint";
import { GOOGLE, entrarConGoogle, stubGoogle } from "./test/google-flow";
import {
  ADMIN_EMAIL,
  TEST_ORIGIN,
  STRONG_PASSWORD,
  authRequest,
  buildAuth,
  captureLogger,
  closeDatabasesAfterAll,
  cookieHeader,
  ownerDb,
  resetAccessState,
  seedAdmin,
  seedMember,
  signInAdmin,
  webDb,
} from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);
afterEach(() => vi.unstubAllGlobals());

interface Rechazo {
  evento: string;
  causa: string;
  userId?: string;
  ruta?: string;
}

/** Rechazos de enlace registrados, ya interpretados: nunca deben llevar el correo. */
function rechazos(lineas: string[]): Rechazo[] {
  return lineas
    .join("")
    .split("\n")
    .filter((linea) => linea.includes("auth.enlace-rechazado"))
    .map((linea) => JSON.parse(linea) as Rechazo);
}

function causas(lineas: string[]): string[] {
  return rechazos(lineas).map((r) => r.causa);
}

async function cuentasGoogle() {
  return ownerDb().select().from(account).where(eq(account.providerId, "google"));
}

/** Miembro no administrador con contraseña propia y sesión iniciada por HTTP. */
async function miembroConSesion(auth: ReturnType<typeof buildAuth>) {
  const { userId } = await seedMember("member");
  const [fila] = await ownerDb().select().from(user).where(eq(user.id, userId));
  const ahora = new Date();
  await ownerDb()
    .insert(account)
    .values({ id: randomUUID(), accountId: userId, providerId: "credential", userId, password: await hashPassword(STRONG_PASSWORD), createdAt: ahora, updatedAt: ahora });
  const respuesta = await auth.handler(authRequest("/sign-in/email", { email: fila!.email, password: STRONG_PASSWORD }));
  expect(respuesta.status).toBe(200);
  return { userId, email: fila!.email, cookie: cookieHeader(respuesta) };
}

/** El rechazo propio responde 403 con el mensaje fijo, sin revelar el motivo concreto al cliente. */
async function expectRechazo(respuesta: Response): Promise<void> {
  expect(respuesta.status).toBe(403);
  expect(await respuesta.json()).toMatchObject({ message: "Solo la cuenta del administrador puede enlazarse con un proveedor externo." });
}

function expectAceptada(respuesta: Response): void {
  expect(respuesta.status).toBeLessThan(400);
  expect(respuesta.headers.get("location") ?? "").not.toMatch(/error=/);
}

describe("control propio del perfil de Google", () => {
  const { logger, lines } = captureLogger();

  it("acepta el perfil verificado del administrador, sin distinguir mayúsculas", () => {
    expect(() => assertGoogleProfile({ email: "Admin@Example.COM", email_verified: true }, { logger, adminEmail: ADMIN_EMAIL })).not.toThrow();
  });

  it("rechaza un correo no verificado aunque la librería lo hubiera aceptado", () => {
    const captura = captureLogger();
    expect(() => assertGoogleProfile({ email: ADMIN_EMAIL, email_verified: false }, { logger: captura.logger, adminEmail: ADMIN_EMAIL })).toThrowError(
      expect.objectContaining({ status: "FORBIDDEN" }),
    );
    expect(causas(captura.lines())).toEqual(["correo-no-verificado"]);
    expect(captura.lines().join("")).not.toContain(ADMIN_EMAIL);
  });

  it.each([
    ["verificado como texto", { email: ADMIN_EMAIL, email_verified: "true" }, "correo-no-verificado"],
    ["sin campo de verificación", { email: ADMIN_EMAIL }, "correo-no-verificado"],
    ["sin correo", { email_verified: true }, "perfil-invalido"],
    ["correo vacío", { email: "", email_verified: true }, "perfil-invalido"],
    ["correo con espacios al principio", { email: ` ${ADMIN_EMAIL}`, email_verified: true }, "perfil-invalido"],
    ["correo con espacios al final", { email: `${ADMIN_EMAIL} `, email_verified: true }, "perfil-invalido"],
    ["perfil que no es un objeto", "texto", "perfil-invalido"],
    ["correo de otra persona", { email: "otra@example.com", email_verified: true }, "correo-no-administrador"],
  ])("rechaza el perfil %s con su causa", (_nombre, perfil, causa) => {
    const captura = captureLogger();
    expect(() => assertGoogleProfile(perfil, { logger: captura.logger, adminEmail: ADMIN_EMAIL })).toThrowError(expect.objectContaining({ status: "FORBIDDEN" }));
    expect(causas(captura.lines())).toEqual([causa]);
    expect(captura.lines().join("")).not.toContain("otra@example.com");
  });

  it("rechaza todo si el correo del administrador está vacío", () => {
    const captura = captureLogger();
    expect(() => assertGoogleProfile({ email: ADMIN_EMAIL, email_verified: true }, { logger: captura.logger, adminEmail: "  " })).toThrowError(
      expect.objectContaining({ status: "FORBIDDEN" }),
    );
    expect(causas(captura.lines())).toEqual(["administrador-sin-configurar"]);
    expect(lines()).toEqual([]);
  });
});

describe("segunda barrera al crear la cuenta", () => {
  it("rechaza al usuario no administrador y registra su identificador y la ruta, sin correo", async () => {
    const { userId } = await seedMember("member");
    const [fila] = await ownerDb().select().from(user).where(eq(user.id, userId));
    const { logger, lines } = captureLogger();
    await expect(guardAccountLinking({ providerId: "google", userId }, { db: webDb(), logger, adminEmail: ADMIN_EMAIL, path: "/link-social" })).rejects.toMatchObject({
      status: "FORBIDDEN",
    });
    expect(rechazos(lines())).toEqual([expect.objectContaining({ causa: "correo-no-administrador", userId, ruta: "/link-social" })]);
    expect(lines().join("")).not.toContain(fila!.email);
  });

  it("rechaza todo enlace si el correo del administrador está vacío, incluso al usuario con el correo habitual", async () => {
    await seedAdmin();
    const [admin] = await ownerDb().select().from(user);
    const { logger, lines } = captureLogger();
    await expect(guardAccountLinking({ providerId: "google", userId: admin!.id }, { db: webDb(), logger, adminEmail: "" })).rejects.toMatchObject({ status: "FORBIDDEN" });
    expect(causas(lines())).toEqual(["administrador-sin-configurar"]);
  });

  it("deja pasar el enlace del administrador sin registrar nada", async () => {
    await seedAdmin();
    const [admin] = await ownerDb().select().from(user);
    const { logger, lines } = captureLogger();
    await guardAccountLinking({ providerId: "google", userId: admin!.id }, { db: webDb(), logger, adminEmail: "ADMIN@example.com" });
    expect(lines()).toEqual([]);
  });
});

describe("enlace restringido de Google por el flujo HTTP real", () => {
  it("enlaza Google al administrador existente si el correo viene verificado, sin tokens ni usuario nuevo", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const respuesta = await entrarConGoogle(auth, { email: "Admin@Example.COM", email_verified: true });
    expectAceptada(respuesta);
    expect(causas(lines())).toEqual([]);
    const usuarios = await ownerDb().select().from(user);
    expect(usuarios).toHaveLength(1);
    const cuentas = await cuentasGoogle();
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]).toMatchObject({ userId: usuarios[0]!.id, accessToken: null, refreshToken: null, idToken: null });
  });

  it("tras enlazarse, el administrador sigue pudiendo entrar con Google", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    for (const _vez of [1, 2]) expectAceptada(await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: true }));
    expect(causas(lines())).toEqual([]);
    expect(await cuentasGoogle()).toHaveLength(1);
  });

  it.each([
    ["Google ya no da el correo por verificado", "mismo", false, "correo-no-verificado"],
    ["la misma cuenta de Google llega con otro correo", "otra@example.com", true, "correo-no-administrador"],
  ])("con el administrador ya enlazado, rechaza un nuevo inicio de sesión cuando %s", async (_nombre, correo, verificado, causa) => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    expectAceptada(await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: true }));
    const sesionesAntes = await ownerDb().select().from(session);
    const email = correo === "mismo" ? ADMIN_EMAIL : correo;
    await expectRechazo(await entrarConGoogle(auth, { email, email_verified: verificado }));
    expect(causas(lines())).toEqual([causa]);
    expect(lines().join("")).not.toContain("otra@example.com");
    expect(await ownerDb().select().from(session)).toHaveLength(sesionesAntes.length);
    const cuentas = await cuentasGoogle();
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });

  it("no enlaza Google a otro usuario existente aunque el correo venga verificado, y lo registra sin el correo", async () => {
    const { userId } = await seedMember("member");
    const [otro] = await ownerDb().select().from(user).where(eq(user.id, userId));
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const respuesta = await entrarConGoogle(auth, { email: otro!.email, email_verified: true });
    await expectRechazo(respuesta);
    expect(causas(lines())).toEqual(["correo-no-administrador"]);
    expect(lines().join("")).not.toContain(otro!.email);
    expect(await cuentasGoogle()).toHaveLength(0);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
  });

  it("no enlaza Google al administrador si Google no da el correo por verificado: lo rechaza nuestro control", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const respuesta = await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: false });
    await expectRechazo(respuesta);
    expect(causas(lines())).toEqual(["correo-no-verificado"]);
    expect(await cuentasGoogle()).toHaveLength(0);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
  });

  it("no crea usuario ni cuenta con un correo sin usuario, verificado o no", async () => {
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    for (const verificado of [true, false]) {
      const respuesta = await entrarConGoogle(auth, { email: "nuevo@example.com", email_verified: verificado });
      await expectRechazo(respuesta);
    }
    expect(causas(lines())).toEqual(["correo-no-administrador", "correo-no-verificado"]);
    expect(lines().join("")).not.toContain("nuevo@example.com");
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(account)).toHaveLength(0);
  });

  it("rechaza todo enlace si el correo del administrador está vacío", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger, adminEmail: "" });
    const respuesta = await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: true });
    await expectRechazo(respuesta);
    expect(causas(lines())).toEqual(["administrador-sin-configurar"]);
    expect(await cuentasGoogle()).toHaveLength(0);
  });
});

describe("enlace explícito con sesión iniciada (/link-social)", () => {
  it("un miembro no administrador no crea la cuenta de Google con su propio correo", async () => {
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const miembro = await miembroConSesion(auth);
    const respuesta = await entrarConGoogle(auth, { email: miembro.email, email_verified: true }, { inicio: "/link-social", cookieSesion: miembro.cookie });
    await expectRechazo(respuesta);
    expect(causas(lines())).toEqual(["correo-no-administrador"]);
    expect(lines().join("")).not.toContain(miembro.email);
    expect(await cuentasGoogle()).toHaveLength(0);
  });

  it("documenta el comportamiento de la librería: un miembro no administrador no enlaza la cuenta de Google del administrador (email_does_not_match)", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const miembro = await miembroConSesion(auth);
    const respuesta = await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: true }, { inicio: "/link-social", cookieSesion: miembro.cookie });
    expect(respuesta.status).toBe(302);
    expect(new URL(respuesta.headers.get("location") ?? "", "https://atalaya.test").searchParams.get("error")).toBe("email_does_not_match");
    expect(causas(lines())).toEqual([]);
    expect(await cuentasGoogle()).toHaveLength(0);
  });

  it("el administrador con sesión no enlaza una cuenta de Google de otro correo", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const cookie = cookieHeader(await signInAdmin(auth));
    const respuesta = await entrarConGoogle(auth, { email: "otra@example.com", email_verified: true }, { inicio: "/link-social", cookieSesion: cookie });
    await expectRechazo(respuesta);
    expect(causas(lines())).toEqual(["correo-no-administrador"]);
    expect(await cuentasGoogle()).toHaveLength(0);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
  });

  it("el administrador con sesión enlaza su propia cuenta de Google verificada, sin tokens", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const cookie = cookieHeader(await signInAdmin(auth));
    const respuesta = await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: true }, { inicio: "/link-social", cookieSesion: cookie });
    expectAceptada(respuesta);
    expect(causas(lines())).toEqual([]);
    const cuentas = await cuentasGoogle();
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });
});

describe("entrada con idToken directo", () => {
  /** Petición por el filtro de rutas real, delante de Better Auth, desde una IP nueva. */
  async function porEndpoint(auth: ReturnType<typeof buildAuth>, ruta: string, cuerpo: string, cabeceras: Record<string, string> = {}) {
    const { deps, lines } = buildApiDeps();
    const peticion = new Request(`${SECURE_ORIGIN}/api/auth${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: SECURE_ORIGIN, ...cabeceras },
      body: cuerpo,
    });
    const respuesta = await handleAuthRequest(peticion, { config: deps.config, limiter: deps.limiter, handler: (r) => auth.handler(r), logger: deps.logger }, uniqueIp());
    return { respuesta, lines };
  }

  function llamadasAGoogle(): number {
    return vi.mocked(fetch).mock.calls.filter(([entrada]) => String(entrada instanceof Request ? entrada.url : entrada).includes("googleapis.com")).length;
  }

  async function expectIdTokenRechazado(respuesta: Response, lines: () => string[]) {
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toMatchObject({ error: { code: "id_token_no_permitido", message: expect.stringContaining("solo funciona por redirección") } });
    const registro = lines().join("");
    expect(registro).toContain("auth.id-token-rechazado");
    expect(registro).not.toContain("token-secreto-de-prueba");
    expect(registro).not.toContain(ADMIN_EMAIL);
    expect(llamadasAGoogle()).toBe(0);
    expect(await cuentasGoogle()).toHaveLength(0);
    expect(await ownerDb().select().from(session)).toHaveLength(0);
  }

  const cuerpoConIdToken = JSON.stringify({ provider: "google", idToken: { token: "token-secreto-de-prueba" } });

  it("rechaza /sign-in/social con idToken antes de llegar a la librería y sin contactar con Google", async () => {
    await seedAdmin();
    stubGoogle({ email: ADMIN_EMAIL, email_verified: true });
    const { respuesta, lines } = await porEndpoint(buildAuth({ google: GOOGLE }), "/sign-in/social", cuerpoConIdToken);
    await expectIdTokenRechazado(respuesta, lines);
  });

  it("rechaza /link-social con idToken aunque haya sesión de administrador", async () => {
    await seedAdmin();
    const auth = buildAuth({ google: GOOGLE });
    const cookie = cookieHeader(await signInAdmin(auth));
    const sesionesAntes = await ownerDb().select().from(session);
    stubGoogle({ email: ADMIN_EMAIL, email_verified: true });
    const { respuesta, lines } = await porEndpoint(auth, "/link-social", cuerpoConIdToken, { cookie });
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toMatchObject({ error: { code: "id_token_no_permitido" } });
    const registro = lines().join("");
    expect(registro).toContain("auth.id-token-rechazado");
    expect(registro).not.toContain("token-secreto-de-prueba");
    expect(llamadasAGoogle()).toBe(0);
    expect(await cuentasGoogle()).toHaveLength(0);
    expect(await ownerDb().select().from(session)).toHaveLength(sesionesAntes.length);
  });

  it.each([
    ["no es JSON", "esto no es json"],
    ["está vacío", ""],
    ["es un array", "[1,2]"],
    ["es JSON sin idToken", JSON.stringify({ provider: "google" })],
  ])("con un cuerpo que %s no hay error 500 ni se confunde con un idToken", async (_nombre, cuerpo) => {
    await seedAdmin();
    const { respuesta, lines } = await porEndpoint(buildAuth({ google: GOOGLE }), "/sign-in/social", cuerpo);
    expect(respuesta.status).toBeLessThan(500);
    expect(lines().join("")).not.toContain("auth.id-token-rechazado");
  });

  it("la redirección normal del administrador sigue enlazando por el filtro de rutas", async () => {
    await seedAdmin();
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const { respuesta: inicio } = await porEndpoint(auth, "/sign-in/social", JSON.stringify({ provider: "google", callbackURL: "/" }));
    expect(inicio.status).toBe(200);
    const { url } = (await inicio.json()) as { url: string };
    const state = new URL(url).searchParams.get("state");
    stubGoogle({ email: ADMIN_EMAIL, email_verified: true });
    const respuesta = await auth.handler(new Request(`${TEST_ORIGIN}/api/auth/callback/google?code=codigo&state=${state}`, { headers: { cookie: cookieHeader(inicio), origin: TEST_ORIGIN } }));
    expectAceptada(respuesta);
    expect(causas(lines())).toEqual([]);
    expect(await cuentasGoogle()).toHaveLength(1);
  });
});
