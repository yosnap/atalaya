import { createHash, randomBytes } from "node:crypto";
import { getEnv } from "../env";

/** Alcances de solo lectura que pide Atalaya a Google; ninguno permite escribir. */
export const GOOGLE_ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
export const GOOGLE_TAGMANAGER_SCOPE = "https://www.googleapis.com/auth/tagmanager.readonly";
export const GOOGLE_SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const GOOGLE_EMAIL_SCOPE = "https://www.googleapis.com/auth/userinfo.email";

/** Alcances de recursos: con todos concedidos la cuenta es completa; si falta alguno, queda parcial. */
export const GOOGLE_RESOURCE_SCOPES = [GOOGLE_ANALYTICS_SCOPE, GOOGLE_TAGMANAGER_SCOPE, GOOGLE_SEARCH_CONSOLE_SCOPE] as const;
export const GOOGLE_READ_SCOPES = ["openid", GOOGLE_EMAIL_SCOPE, ...GOOGLE_RESOURCE_SCOPES] as const;

/** Alcance de Google Ads: solo se pide con consentimiento incremental, nunca en el acceso ni en la conexión de analíticas. */
export const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
/** Mientras el proyecto de Google esté en modo de prueba, el refresh token caduca a los 7 días. */
export const GOOGLE_ADS_TESTING_MODE_NOTICE =
  "Si el proyecto de Google sigue en modo de prueba, la autorización de Google Ads caduca a los 7 días y habrá que volver a conectarla.";

export const GOOGLE_AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** Ruta del callback, fija: solo el origen cambia según el entorno. */
export const GOOGLE_CALLBACK_PATH = "/api/conexiones/google/callback";
export const GOOGLE_ADS_CALLBACK_PATH = "/api/conexiones/google-ads/callback";
export const GOOGLE_STATE_TTL_MS = 10 * 60 * 1000;

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Fijo por entorno (origen de `BETTER_AUTH_URL`); nunca se deriva de la cabecera `Host`. */
  redirectUri: string;
}

/**
 * Cliente OAuth de lectura: el propio (`GOOGLE_READ_*`) si existe; si no, el mismo cliente del acceso
 * (`GOOGLE_CLIENT_*`), con su propio callback y consentimiento aparte. `undefined` si no hay ninguno.
 */
export function googleConfigFromEnv(): GoogleOAuthConfig | undefined {
  const env = getEnv();
  const propio = env.GOOGLE_READ_CLIENT_ID && env.GOOGLE_READ_CLIENT_SECRET;
  const clientId = propio ? env.GOOGLE_READ_CLIENT_ID : env.GOOGLE_CLIENT_ID;
  const clientSecret = propio ? env.GOOGLE_READ_CLIENT_SECRET : env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return undefined;
  return {
    clientId,
    clientSecret,
    redirectUri: `${new URL(env.BETTER_AUTH_URL).origin}${GOOGLE_CALLBACK_PATH}`,
  };
}

export const hashState = (state: string) => createHash("sha256").update(state).digest("hex");

export function newPkce() {
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export const newState = () => randomBytes(32).toString("base64url");

/** `consent` solo cuando hace falta un refresh token nuevo; con cuenta ya conectada se elige cuenta sin repetir el consentimiento. */
export type GooglePrompt = "consent" | "select_account";

export function buildAuthorizationUrl(config: GoogleOAuthConfig, input: { state: string; codeChallenge: string; prompt: GooglePrompt }): string {
  const url = new URL(GOOGLE_AUTHORIZATION_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_READ_SCOPES.join(" "),
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: input.prompt,
  }).toString();
  return url.toString();
}

/** Callback del consentimiento de Ads: mismo origen que el de lectura, ruta propia (hay que registrarla en el cliente OAuth). */
export const adsRedirectUri = (config: GoogleOAuthConfig) => `${new URL(config.redirectUri).origin}${GOOGLE_ADS_CALLBACK_PATH}`;

/** Consentimiento incremental: solo el alcance de Ads, conservando lo ya concedido (`include_granted_scopes`). */
export function buildAdsAuthorizationUrl(config: GoogleOAuthConfig, input: { state: string; codeChallenge: string }): string {
  const url = new URL(GOOGLE_AUTHORIZATION_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: adsRedirectUri(config),
    response_type: "code",
    scope: GOOGLE_ADS_SCOPE,
    include_granted_scopes: "true",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
  }).toString();
  return url.toString();
}
