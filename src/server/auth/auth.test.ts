import { like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, organization, session, user } from "../db/schema/auth";
import { guardRegistration } from "./registration";
import {
  ADMIN_EMAIL,
  STRONG_PASSWORD,
  authRequest,
  buildAuth,
  captureLogger,
  closeDatabasesAfterAll,
  cookieHeader,
  ownerDb,
  resetAccessState,
  seedAdmin,
  signInAdmin,
  signUp,
} from "./test/helpers";

closeDatabasesAfterAll();

const auth = buildAuth();
beforeEach(resetAccessState);
afterEach(() => vi.useRealTimers());

describe("alta web cerrada", () => {
  it("rechaza el alta por contraseña sin usuarios, también con el correo del administrador", async () => {
    for (const email of ["intruso@example.com", ADMIN_EMAIL, "Admin@Example.COM"]) {
      const respuesta = await signUp(auth, email);
      expect(respuesta.status).toBe(400);
      expect(await respuesta.json()).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
    }
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(account)).toHaveLength(0);
    expect(await ownerDb().select().from(organization).where(like(organization.name, "Espacio de %"))).toHaveLength(0);
  });

  it("rechaza el alta por contraseña con usuarios existentes y no cambia nada", async () => {
    await seedAdmin();
    const respuestas = await Promise.all(["otra@example.com", ADMIN_EMAIL].map((email) => signUp(auth, email)));
    // Mismo rechazo para ambos: no se revela que el correo del administrador ya tiene cuenta.
    expect(respuestas.map((r) => r.status)).toEqual([400, 400]);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
  });

  it("rechaza veinte altas simultáneas sin crear ningún usuario", async () => {
    const respuestas = await Promise.all(Array.from({ length: 20 }, () => signUp(auth, ADMIN_EMAIL)));
    expect(respuestas.every((r) => r.status === 400)).toBe(true);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
  });
});

describe("alta por Google", () => {
  it("el guardián de altas rechaza también la ruta de contraseña si algún día se reabriera el alta", () => {
    expect(() => guardRegistration("/sign-up/email", { logger: captureLogger().logger })).toThrowError(/auth:create-admin/);
  });

  it("nunca crea usuarios: ni el correo del administrador ni otro, verificados o no", () => {
    const { logger } = captureLogger();
    for (const path of ["/callback/google", "/sign-in/social"]) {
      expect(() => guardRegistration(path, { logger })).toThrowError(expect.objectContaining({ status: "FORBIDDEN" }));
    }
  });

  it("explica que Google solo permite entrar a quien ya tiene cuenta", () => {
    expect(() => guardRegistration("/callback/google", { logger: captureLogger().logger })).toThrowError(/Google solo permite entrar/);
  });

  it("el flujo de Google con un correo sin usuario no crea usuario ni cuenta", async () => {
    const conGoogle = buildAuth({ google: { clientId: "id-de-prueba", clientSecret: "secreto-de-prueba" } });
    const contexto = await conGoogle.$context;
    await expect(
      contexto.internalAdapter.createOAuthUser({ email: "nuevo@example.com", name: "Nuevo", emailVerified: true }, { providerId: "google", accountId: "g-1" }),
    ).rejects.toMatchObject({ status: "FORBIDDEN" });
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(account)).toHaveLength(0);
  });

  it("no almacena tokens de Google y solo permite enlazar al administrador", async () => {
    await seedAdmin();
    const [admin] = await ownerDb().select().from(user);
    const conGoogle = buildAuth({ google: { clientId: "id-de-prueba", clientSecret: "secreto-de-prueba" } });
    const contexto = await conGoogle.$context;
    expect(contexto.options.account?.accountLinking?.enabled).toBe(true);
    const hooks = contexto.options.databaseHooks?.account;
    const creada = await hooks!.create!.before!({ providerId: "google", userId: admin!.id, accessToken: "a", refreshToken: "r", idToken: "i" } as never, null);
    expect(creada).toMatchObject({ data: { accessToken: null, refreshToken: null, idToken: null } });
  });

  it("sin credenciales de Google la aplicación arranca con Google desactivado", async () => {
    const contexto = await auth.$context;
    expect(contexto.options.socialProviders).toEqual({});
  });
});

describe("sesión", () => {
  async function signedIn() {
    await seedAdmin();
    const alta = await signInAdmin(auth);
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

  it("entra con correo y contraseña tras crear el administrador por comando", async () => {
    await seedAdmin();
    const respuesta = await signInAdmin(auth);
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
    await seedAdmin();
    const [cuenta] = await ownerDb().select().from(account);
    expect(cuenta?.password).toBeTruthy();
    expect(cuenta?.password).not.toContain(STRONG_PASSWORD);
  });
});
