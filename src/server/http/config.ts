import { getEnv } from "../env";
import { DEFAULT_MAX_BODY_BYTES, type TransportConfig } from "./request-context";

/** Política de transporte a partir del entorno validado. */
export function transportConfigFromEnv(): TransportConfig {
  const env = getEnv();
  return {
    trustedProxies: env.ATALAYA_TRUSTED_PROXIES,
    // El origen propio de la aplicación siempre es de confianza; los demás se declaran en el entorno.
    trustedOrigins: [...new Set([new URL(env.BETTER_AUTH_URL).origin, ...env.ATALAYA_TRUSTED_ORIGINS])],
    production: env.NODE_ENV === "production",
    maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
  };
}
