import { getEnv } from "../env";
import { TIKTOK_API_VERSION, TIKTOK_HOST } from "../connectors/ads/constants";

/** Pantalla de autorización del anunciante en TikTok for Business (pendiente de confirmar con la app real: ver `docs/campanas-apis.md`). */
export const TIKTOK_AUTHORIZATION_URL = `https://${TIKTOK_HOST}/portal/auth`;
/** Intercambio del `auth_code` por el token del anunciante. */
export const TIKTOK_TOKEN_URL = `https://${TIKTOK_HOST}/open_api/${TIKTOK_API_VERSION}/oauth2/access_token/`;
/** Ruta del callback, fija: solo el origen cambia según el entorno. */
export const TIKTOK_CALLBACK_PATH = "/api/conexiones/tiktok/callback";
export const TIKTOK_STATE_TTL_MS = 10 * 60 * 1000;

export interface TikTokOAuthConfig {
  appId: string;
  appSecret: string;
  /** Fijo por entorno (origen de `BETTER_AUTH_URL`); nunca se deriva de la cabecera `Host`. */
  redirectUri: string;
}

/** `undefined` sin `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET`: la plataforma queda desactivada. */
export function tiktokConfigFromEnv(): TikTokOAuthConfig | undefined {
  const env = getEnv();
  if (!env.TIKTOK_APP_ID || !env.TIKTOK_APP_SECRET) return undefined;
  return { appId: env.TIKTOK_APP_ID, appSecret: env.TIKTOK_APP_SECRET, redirectUri: `${new URL(env.BETTER_AUTH_URL).origin}${TIKTOK_CALLBACK_PATH}` };
}

export function buildTikTokAuthorizationUrl(config: TikTokOAuthConfig, state: string): string {
  const url = new URL(TIKTOK_AUTHORIZATION_URL);
  url.search = new URLSearchParams({ app_id: config.appId, state, redirect_uri: config.redirectUri }).toString();
  return url.toString();
}

/** Resultado que se devuelve a la pantalla en `?tiktok=`. */
export type TikTokResult = "conectada" | "denegada" | "no_configurado" | "modulo_apagado" | "sin_anunciantes" | "token_rechazado" | "error";

export const TIKTOK_RESULT_MESSAGES: Record<TikTokResult, string> = {
  conectada: "TikTok Ads conectado.",
  denegada: "No se concedió el acceso a TikTok Ads.",
  no_configurado: "TikTok Ads está desactivado: faltan TIKTOK_APP_ID y TIKTOK_APP_SECRET.",
  modulo_apagado: "El módulo de campañas está apagado.",
  sin_anunciantes: "TikTok no ha concedido ningún anunciante. Vuelve a autorizar eligiendo al menos una cuenta.",
  token_rechazado: "TikTok rechazó el código de autorización. Vuelve a conectar.",
  error: "No se pudo completar la conexión con TikTok. Inténtalo de nuevo.",
};
