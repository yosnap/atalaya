import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { inArray, like } from "drizzle-orm";
import { pino, type Logger } from "pino";
import { createAdmin } from "../create-admin";
import { createAuth, type Auth } from "../create-auth";
import { closeDatabasesAfterAll, ownerDb, webDb } from "../../db/test/helpers";
import { registrationState, workspaceApiKey } from "../../db/schema/access";
import { member, organization, user } from "../../db/schema/auth";

export const TEST_ORIGIN = "https://atalaya.test";
export const ADMIN_EMAIL = "admin@example.com";
export const STRONG_PASSWORD = "una-contrasena-larga-y-segura";

export { closeDatabasesAfterAll, ownerDb, webDb };

/** Logger sin redacción que guarda cada línea, para probar que el propio código no escribe secretos. */
export function captureLogger(): { logger: Logger; lines: () => string[] } {
  const lineas: string[] = [];
  const destino = new Writable({
    write(trozo, _codificacion, listo) {
      lineas.push(String(trozo));
      listo();
    },
  });
  return { logger: pino({ level: "debug" }, destino), lines: () => lineas };
}

export function buildAuth(opciones: { google?: { clientId: string; clientSecret: string }; logger?: Logger; adminEmail?: string } = {}): Auth {
  return createAuth(
    {
      secret: "x".repeat(40),
      baseURL: TEST_ORIGIN,
      trustedOrigins: [TEST_ORIGIN],
      google: opciones.google,
      adminEmail: opciones.adminEmail ?? ADMIN_EMAIL,
      logger: opciones.logger ?? pino({ level: "silent" }),
    },
    webDb(),
  );
}

export function authRequest(path: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}): Request {
  return new Request(`${TEST_ORIGIN}/api/auth${path}`, {
    method: cuerpo === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", origin: TEST_ORIGIN, ...cabeceras },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}

export function signUp(auth: Auth, email: string, password = STRONG_PASSWORD, name = "Persona de prueba"): Promise<Response> {
  return auth.handler(authRequest("/sign-up/email", { email, password, name }));
}

/** Crea el administrador por el único camino de alta: el mismo que el comando `auth:create-admin`. */
export function seedAdmin(password = STRONG_PASSWORD): ReturnType<typeof createAdmin> {
  return createAdmin(webDb(), { adminEmail: ADMIN_EMAIL, password });
}

/** Abre sesión por HTTP con el administrador y devuelve la respuesta de acceso. */
export function signInAdmin(auth: Auth, password = STRONG_PASSWORD): Promise<Response> {
  return auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password }));
}

/** Convierte las cabeceras `set-cookie` de una respuesta en la cabecera `cookie` de la siguiente petición. */
export function cookieHeader(respuesta: Response): string {
  return respuesta.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

/** Deja la base sin usuarios, sin cierre de registro y sin los espacios creados en las pruebas. */
export async function resetAccessState(): Promise<void> {
  const db = ownerDb();
  const espacios = await db.select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
  if (espacios.length > 0) {
    const ids = espacios.map((e) => e.id);
    await db.delete(workspaceApiKey).where(inArray(workspaceApiKey.workspaceId, ids));
    await db.delete(organization).where(inArray(organization.id, ids));
  }
  await db.delete(user);
  await db.delete(registrationState);
}

/** Inserta un usuario directamente (sin pasar por el alta) con un rol en un espacio propio. */
export async function seedMember(role: "owner" | "admin" | "member", workspaceId?: string) {
  const db = ownerDb();
  const userId = randomUUID();
  const ahora = new Date();
  await db.insert(user).values({ id: userId, name: `Usuario ${role}`, email: `${userId}@example.com`, emailVerified: true, createdAt: ahora, updatedAt: ahora });
  let espacio = workspaceId;
  if (!espacio) {
    espacio = randomUUID();
    await db.insert(organization).values({ id: espacio, name: `Espacio de ${role}`, slug: `espacio-${espacio}`, createdAt: ahora });
  }
  await db.insert(member).values({ id: randomUUID(), organizationId: espacio, userId, role, createdAt: ahora });
  return { userId, workspaceId: espacio };
}
