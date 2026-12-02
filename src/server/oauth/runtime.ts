import type { AdAccountsDeps } from "../campaigns/accounts";
import { getAuthDatabase, getWorkspaceData } from "../db";
import { safeFetchTransport } from "../connectors/safe-fetch";
import { getEnv } from "../env";
import { isAdPlatformEnabled } from "../connectors/ads/platforms";
import { getApiDeps } from "../api/runtime";
import { resolveSesion } from "../ui/session";
import { googleConfigFromEnv } from "./google-config";
import { createGoogleTokenManager, type GoogleTokenManager } from "./google-tokens";
import type { GoogleEndpointDeps } from "./google-endpoint";
import type { GoogleOAuthDeps } from "./google";
import type { MetaOAuthDeps } from "./meta";
import type { TikTokEndpointDeps } from "./tiktok-endpoint";
import { tiktokConfigFromEnv } from "./tiktok-config";

let compartido: { endpoint: GoogleEndpointDeps; oauth: GoogleOAuthDeps } | undefined;

/** Dependencias reales del proceso web para el OAuth de Google; se crean al primer uso. */
export function getGoogleDeps() {
  compartido ??= (() => {
    const { config, limiter } = getApiDeps();
    const db = getAuthDatabase();
    const getData = (workspaceId: string) => getWorkspaceData(workspaceId, "web");
    const oauth: GoogleOAuthDeps = { db, getData, config: googleConfigFromEnv(), adsEnabled: isAdPlatformEnabled(getEnv(), "google_ads"), transport: safeFetchTransport };
    return { oauth, endpoint: { config, limiter, oauth, resolveSession: resolveSesion } };
  })();
  return compartido;
}

let gestor: GoogleTokenManager | undefined;

/** Gestor de tokens del proceso web (el trabajador crea el suyo con su propia base de datos). */
export function getGoogleTokens(): GoogleTokenManager | undefined {
  const { oauth } = getGoogleDeps();
  if (!oauth.config) return undefined;
  gestor ??= createGoogleTokenManager({ db: oauth.db, getData: oauth.getData, config: oauth.config, transport: oauth.transport });
  return gestor;
}

let tiktok: TikTokEndpointDeps | undefined;

/** Dependencias reales del proceso web para el OAuth de TikTok; se crean al primer uso. */
export function getTikTokDeps(): TikTokEndpointDeps {
  tiktok ??= (() => {
    const { config, limiter } = getApiDeps();
    const oauth = { db: getAuthDatabase(), getData: (w: string) => getWorkspaceData(w, "web"), config: tiktokConfigFromEnv(), transport: safeFetchTransport };
    return { config, limiter, oauth, resolveSession: resolveSesion };
  })();
  return tiktok;
}

let meta: MetaOAuthDeps | undefined;

/** Dependencias reales del proceso web para la conexión de Meta con usuario del sistema. */
export function getMetaDeps(): MetaOAuthDeps {
  const env = getEnv();
  meta ??= {
    db: getAuthDatabase(),
    getData: (w: string) => getWorkspaceData(w, "web"),
    app: env.META_APP_ID && env.META_APP_SECRET ? { appId: env.META_APP_ID, appSecret: env.META_APP_SECRET } : undefined,
    transport: safeFetchTransport,
  };
  return meta;
}

let anuncios: AdAccountsDeps | undefined;

/** Dependencias reales del proceso web para descubrir y vincular cuentas publicitarias. */
export function getAdAccountsDeps(): AdAccountsDeps {
  anuncios ??= (() => {
    const app = tiktokConfigFromEnv();
    return {
      db: getAuthDatabase(),
      getData: (w: string) => getWorkspaceData(w, "web"),
      transport: safeFetchTransport,
      tiktokApp: app ? { appId: app.appId, appSecret: app.appSecret } : undefined,
    };
  })();
  return anuncios;
}
