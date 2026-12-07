import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Logger } from "pino";
import type { Database } from "../db";
import { account, session, user, verification } from "../db/schema/auth";
import { assertGoogleProfile, guardAccountLinking } from "./google-linking";
import { guardRegistration } from "./registration";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../../shared/password";

export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 30;
export const SESSION_RENEWAL_SECONDS = 60 * 60 * 24;
// La política vive en `shared/password` para que los formularios la validen igual que el servidor.
export { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH };
/** Alcances que se piden a Google: solo identidad, nada más. */
export const GOOGLE_SCOPES = ["openid", "email", "profile"];

export interface AuthConfig {
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  google?: { clientId: string; clientSecret: string };
  /** Correo de `ATALAYA_ADMIN_EMAIL`: el único usuario al que puede enlazarse Google. */
  adminEmail: string;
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

export function createAuth(config: AuthConfig, db: Database) {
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
      transaction: true,
    }),
    emailAndPassword: {
      enabled: true,
      // Alta cerrada: se rechaza antes de mirar si el correo existe, así no se revela qué correos tienen cuenta.
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
    },
    socialProviders: config.google
      ? {
          google: {
            clientId: config.google.clientId,
            clientSecret: config.google.clientSecret,
            scope: GOOGLE_SCOPES,
            // Control propio sobre el perfil de Google, antes de crear o enlazar: lanza si no cumple la regla.
            mapProfileToUser: (perfil: unknown) => {
              assertGoogleProfile(perfil, { logger: log, adminEmail: config.adminEmail });
              return {};
            },
          },
        }
      : {},
    // Enlace de Google al usuario existente. La regla (correo de Google verificado y del administrador) la
    // comprueban `assertGoogleProfile` sobre el perfil y `guardAccountLinking` sobre el usuario local al
    // crear la cuenta. `allowDifferentEmails: false` y `trustedProviders: []` fijan lo que la librería
    // exigiría de todos modos; el administrador nace con el correo verificado.
    account: { accountLinking: { enabled: true, allowDifferentEmails: false, trustedProviders: [] } },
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
          // El alta por HTTP está cerrada siempre: el primer usuario lo crea `auth:create-admin`.
          before: async (_nuevo, contexto) => guardRegistration(contexto?.path, { logger: log }),
        },
      },
      account: {
        create: {
          before: async (cuenta, contexto) => {
            await guardAccountLinking(cuenta, { db, logger: log, adminEmail: config.adminEmail, path: contexto?.path });
            return { data: { ...cuenta, ...NO_TOKENS } };
          },
        },
        update: { before: async (cuenta) => ({ data: { ...cuenta, ...NO_TOKENS } }) },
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
