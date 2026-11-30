import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db";
import { account, member, session, user, verification } from "../db/schema/auth";
import { ensureOwnerWorkspace } from "./owner-workspace";
import { guardRegistration } from "./registration";
import { activeDb, trackTransactions } from "./transaction-context";

export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30;
export const SESSION_RENEWAL_SECONDS = 60 * 60 * 24;
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;
/** Alcances que se piden a Google: solo identidad, nada más. */
export const GOOGLE_SCOPES = ["openid", "email", "profile"];

export interface AuthConfig {
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  adminEmail: string;
  google?: { clientId: string; clientSecret: string };
  logger: Logger;
}

/** Campos de token que nunca se guardan: Atalaya usa Google solo para identificar a la persona. */
const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
} as const;

export function createAuth(config: AuthConfig, baseDb: Database) {
  const db = trackTransactions(baseDb);
  const secure = config.baseURL.startsWith("https://") || process.env.NODE_ENV === "production";
  const log = config.logger;

  if (!config.google) {
    log.info({ evento: "auth.google-desactivado" }, "Google desactivado: faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET");
  }

  return betterAuth({
    appName: "Atalaya",
    secret: config.secret,
    baseURL: config.baseURL,
    basePath: "/api/auth",
    trustedOrigins: config.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
      // Imprescindible: el cierre del registro se escribe en la misma transacción que el usuario.
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    socialProviders: config.google
      ? {
          google: {
            clientId: config.google.clientId,
            clientSecret: config.google.clientSecret,
            scope: GOOGLE_SCOPES,
          },
        }
      : {},
    account: { accountLinking: { enabled: false } },
    session: { expiresIn: SESSION_DURATION_SECONDS, updateAge: SESSION_RENEWAL_SECONDS },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
    },
    // Los límites de acceso y alta (5 por minuto y 20 por hora por IP) los aplica `auth-endpoint.ts`
    // con contadores compartidos en Postgres; el limitador de Better Auth admite una sola ventana.
    rateLimit: { enabled: false },
    databaseHooks: {
      user: {
        create: {
          before: async (nuevo, contexto) => {
            await guardRegistration(nuevo, contexto?.path, { adminEmail: config.adminEmail, logger: log });
            return { data: nuevo };
          },
          after: async (creado) => {
            await ensureOwnerWorkspace(activeDb(db), creado);
          },
        },
      },
      account: {
        create: { before: async (cuenta) => ({ data: { ...cuenta, ...NO_TOKENS } }) },
        update: { before: async (cuenta) => ({ data: { ...cuenta, ...NO_TOKENS } }) },
      },
      session: {
        create: {
          // Reparación: si el alta se cortó tras crear el usuario, el espacio se completa al iniciar sesión.
          before: async (sesion) => {
            const conexion = activeDb(db);
            const [propietario] = await conexion.select().from(user).where(eq(user.id, sesion.userId)).limit(1);
            if (propietario?.email.toLowerCase() === config.adminEmail) {
              const [yaMiembro] = await conexion.select({ id: member.id }).from(member).where(eq(member.userId, propietario.id)).limit(1);
              if (!yaMiembro) await ensureOwnerWorkspace(conexion, propietario);
            }
            return { data: sesion };
          },
        },
      },
    },
    onAPIError: {
      onError: (error) => {
        log.warn({ evento: "auth.error", err: error instanceof Error ? error.message : String(error) }, "Better Auth ha rechazado una petición");
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
