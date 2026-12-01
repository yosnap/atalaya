import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, member, organization, session, user } from "../db/schema/auth";
import { registrationState } from "../db/schema/access";
import { guardRegistration } from "./registration";
import { trackTransactions } from "./transaction-context";
import {
  ADMIN_EMAIL,
  STRONG_PASSWORD,
  authRequest,
  buildAuth,
  closeDatabasesAfterAll,
  cookieHeader,
  ownerDb,
  resetAccessState,
  signUp,
  webDb,
} from "./test/helpers";

closeDatabasesAfterAll();

const auth = buildAuth();
beforeEach(resetAccessState);
afterEach(() => vi.useRealTimers());

describe("alta cerrada", () => {
  it("crea el primer usuario con el correo del administrador, sin distinguir mayúsculas, y su espacio", async () => {
    const respuesta = await signUp(auth, "Admin@Example.COM");
    expect(respuesta.status).toBe(200);
    const [usuario] = await ownerDb().select().from(user);
    const [miembro] = await ownerDb().select().from(member).where(eq(member.userId, usuario!.id));
    expect(miembro?.role).toBe("owner");
    const [espacio] = await ownerDb().select().from(organization).where(eq(organization.id, miembro!.organizationId));
    expect(espacio).toBeDefined();
    const [cierre] = await ownerDb().select().from(registrationState);
    expect(cierre?.firstEmail).toBe(ADMIN_EMAIL);
  });

  it("rechaza cualquier otro correo y no deja rastro", async () => {
    const respuesta = await signUp(auth, "intruso@example.com");
    expect(respuesta.status).toBe(403);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(registrationState)).toHaveLength(0);
  });

  it("rechaza un segundo alta, también con el correo del administrador", async () => {
    expect((await signUp(auth, ADMIN_EMAIL)).status).toBe(200);
    const segundo = await signUp(auth, "otra@example.com");
    expect(segundo.status).toBe(403);
    expect(await segundo.json()).toMatchObject({ message: expect.stringContaining("cerrado") });
    expect((await signUp(auth, ADMIN_EMAIL)).status).toBeGreaterThanOrEqual(400);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
  });

  it("deja un único usuario con veinte altas simultáneas", async () => {
    const respuestas = await Promise.all(Array.from({ length: 20 }, () => signUp(auth, ADMIN_EMAIL)));
    expect(respuestas.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
    expect(await ownerDb().select().from(organization).where(eq(organization.name, "Espacio de Persona de prueba"))).toHaveLength(1);
  });

  it("rechaza una contraseña de menos de 12 caracteres", async () => {
    const respuesta = await signUp(auth, ADMIN_EMAIL, "corta-11-ch");
    expect(respuesta.status).toBe(400);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(registrationState)).toHaveLength(0);
  });
});

describe("alta por Google", () => {
  const alta = (email: string, emailVerified: boolean, path = "/callback/google") =>
    trackTransactions(webDb()).transaction(() => guardRegistration({ email, emailVerified }, path, { adminEmail: ADMIN_EMAIL, logger: buildAuthLogger() }));

  it("rechaza el correo del administrador si Google no lo ha verificado", async () => {
    await expect(alta(ADMIN_EMAIL, false)).rejects.toMatchObject({ status: "FORBIDDEN" });
    expect(await ownerDb().select().from(registrationState)).toHaveLength(0);
  });

  it("rechaza otro correo verificado", async () => {
    await expect(alta("otra@example.com", true)).rejects.toMatchObject({ status: "FORBIDDEN" });
  });

  it("admite al administrador con el correo verificado y después cierra el registro", async () => {
    await expect(alta(ADMIN_EMAIL, true)).resolves.toBeUndefined();
    await expect(alta(ADMIN_EMAIL, true)).rejects.toMatchObject({ status: "FORBIDDEN" });
  });

  it("no almacena tokens de Google y no enlaza cuentas", async () => {
    const conGoogle = buildAuth({ google: { clientId: "id-de-prueba", clientSecret: "secreto-de-prueba" } });
    const contexto = await conGoogle.$context;
    expect(contexto.options.account?.accountLinking?.enabled).toBe(false);
    const hooks = contexto.options.databaseHooks?.account;
    const creada = await hooks!.create!.before!({ accessToken: "a", refreshToken: "r", idToken: "i" } as never);
    expect(creada).toMatchObject({ data: { accessToken: null, refreshToken: null, idToken: null } });
  });

  it("sin credenciales de Google la aplicación arranca con Google desactivado", async () => {
    const contexto = await auth.$context;
    expect(contexto.options.socialProviders).toEqual({});
  });
});

function buildAuthLogger() {
  return buildAuthCapture().logger;
}
import { captureLogger } from "./test/helpers";
function buildAuthCapture() {
  return captureLogger();
}

describe("sesión", () => {
  async function signedIn() {
    const alta = await signUp(auth, ADMIN_EMAIL);
    return { alta, cookie: cookieHeader(alta) };
  }

  it("emite una cookie HttpOnly, Secure y SameSite=Lax de 30 días", async () => {
    const { alta } = await signedIn();
    const [cookie] = alta.headers.getSetCookie().filter((c) => c.includes("session_token"));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Max-Age=2592000/i);
  });

  it("recupera la sesión sin navegador enviando la cookie a la ruta de sesión", async () => {
    const { cookie } = await signedIn();
    const respuesta = await auth.handler(authRequest("/get-session", undefined, { cookie }));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ user: { email: ADMIN_EMAIL } });
  });

  it("sin cookie no hay sesión", async () => {
    const respuesta = await auth.handler(authRequest("/get-session"));
    expect(await respuesta.json()).toBeNull();
  });

  it("entra con correo y contraseña tras el alta", async () => {
    await signUp(auth, ADMIN_EMAIL);
    const respuesta = await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: STRONG_PASSWORD }));
    expect(respuesta.status).toBe(200);
    const mala = await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: "otra-contrasena-larga" }));
    expect(mala.status).toBe(401);
  });

  it("la sesión caduca de forma absoluta a los 90 días aunque se renueve por uso", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const inicio = new Date("2026-03-01T10:00:00.000Z");
    vi.setSystemTime(inicio);
    const { cookie } = await signedIn();
    const [creada] = await ownerDb().select().from(session);
    expect(creada!.expiresAt.getTime() - inicio.getTime()).toBe(30 * 86_400_000);

    // Se usa cada semana: la renovación diaria empuja la caducidad, pero nunca más allá de los 90 días.
    let cookieActual = cookie;
    for (let semana = 1; semana <= 12; semana++) {
      vi.setSystemTime(new Date(inicio.getTime() + semana * 7 * 86_400_000));
      const r = await auth.handler(authRequest("/get-session", undefined, { cookie: cookieActual }));
      cookieActual = cookieHeader(r) || cookieActual;
    }
    const [renovada] = await ownerDb().select().from(session);
    const limite = inicio.getTime() + 90 * 86_400_000;
    expect(renovada!.expiresAt.getTime()).toBeGreaterThan(creada!.expiresAt.getTime());
    expect(renovada!.expiresAt.getTime()).toBeLessThanOrEqual(limite);

    // Un último uso a los 89 días intenta renovar hasta los 119, y la base lo recorta a los 90.
    vi.setSystemTime(new Date(inicio.getTime() + 89 * 86_400_000));
    await auth.handler(authRequest("/get-session", undefined, { cookie: cookieActual }));
    const [tope] = await ownerDb().select().from(session);
    expect(tope!.expiresAt.getTime()).toBe(limite);

    // Pasados los 90 días la sesión ya no es válida.
    vi.setSystemTime(new Date(limite + 60_000));
    const caducada = await auth.handler(authRequest("/get-session", undefined, { cookie: cookieActual }));
    expect(await caducada.json()).toBeNull();
  });
});

describe("cuentas", () => {
  it("guarda la contraseña solo como hash", async () => {
    await signUp(auth, ADMIN_EMAIL);
    const [cuenta] = await ownerDb().select().from(account);
    expect(cuenta?.password).toBeTruthy();
    expect(cuenta?.password).not.toContain(STRONG_PASSWORD);
  });
});
