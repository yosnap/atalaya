import { getAuthDatabase } from "../db";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import { createAuth, type Auth } from "./create-auth";

let instancia: Auth | undefined;

/** Instancia única de Better Auth del proceso, creada con el entorno validado. */
export function getAuth(): Auth {
  if (!instancia) {
    const env = getEnv();
    instancia = createAuth(
      {
        secret: env.BETTER_AUTH_SECRET,
        baseURL: env.BETTER_AUTH_URL,
        trustedOrigins: env.ATALAYA_TRUSTED_ORIGINS,
        google:
          env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
            ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
            : undefined,
        adminEmail: env.ATALAYA_ADMIN_EMAIL,
        logger: getLogger(),
      },
      getAuthDatabase(),
    );
  }
  return instancia;
}
