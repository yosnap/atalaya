import type { Logger } from "pino";
import type { ConnectorTransport } from "../connector";
import { AuthExpiredError } from "../source-reader";
import type { Database, WorkspaceData } from "../../db";
import { getEnv } from "../../env";
import { GOOGLE_ADS_SCOPE, googleConfigFromEnv, type GoogleOAuthConfig } from "../../oauth/google-config";
import { createGoogleTokenManager } from "../../oauth/google-tokens";
import { createTokenLifecycle } from "../../oauth/token-lifecycle";
import type { AdPlatform } from "../../../shared/campaigns";
import type { AdsCredentials } from "./ads-requester";

/** Configuración de plataforma que normalmente sale del entorno; las pruebas la pasan a mano. */
export interface AdsPlatformSettings {
  developerToken?: string | undefined;
  loginCustomerId?: string | undefined;
  metaAppSecret?: string | undefined;
  googleConfig?: GoogleOAuthConfig | undefined;
}

export interface AdsAuthDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
  settings?: AdsPlatformSettings;
}

function platformSettings(deps: AdsAuthDeps): AdsPlatformSettings {
  if (deps.settings) return deps.settings;
  const e = getEnv();
  return { developerToken: e.GOOGLE_ADS_DEVELOPER_TOKEN, loginCustomerId: e.GOOGLE_ADS_LOGIN_CUSTOMER_ID, metaAppSecret: e.META_APP_SECRET, googleConfig: googleConfigFromEnv() };
}

/**
 * Acceso descifrado a una cuenta de anuncios, solo en memoria durante la llamada.
 * Google renueva su token de acceso (con el cerrojo de `campanas`); Meta y TikTok usan el token guardado
 * y, si la plataforma lo rechaza, quien llama da la cuenta de baja con `handleFailure`.
 */
export function createAdsAuth(deps: AdsAuthDeps) {
  const ajustes = platformSettings(deps);
  const lifecycle = createTokenLifecycle({ db: deps.db, getData: deps.getData, ...(deps.logger ? { logger: deps.logger } : {}) });
  const google = ajustes.googleConfig
    ? createGoogleTokenManager({ db: deps.db, getData: deps.getData, config: ajustes.googleConfig, transport: deps.transport, module: "campanas", ...(deps.logger ? { logger: deps.logger } : {}) })
    : undefined;

  async function resolve(workspaceId: string, platform: AdPlatform, accountId: string, opciones: { loginCustomerId?: string | null } = {}): Promise<AdsCredentials> {
    if (platform === "google_ads") {
      if (!google || !ajustes.developerToken) throw new AuthExpiredError("Google Ads no está configurado en este servidor.");
      const cuenta = await deps.getData(workspaceId).providerAccounts.get(accountId);
      if (cuenta && !cuenta.scopesGranted.includes(GOOGLE_ADS_SCOPE)) throw new AuthExpiredError("La cuenta de Google no tiene el permiso de Google Ads (adwords). Vuelve a conectar Google Ads y concede ese permiso.");
      const autorizacion = await google.getAuthorization(workspaceId, accountId);
      const login = opciones.loginCustomerId ?? ajustes.loginCustomerId;
      return { platform, accessToken: autorizacion.replace(/^Bearer /, ""), developerToken: ajustes.developerToken, ...(login ? { loginCustomerId: login } : {}) };
    }
    const tokens = await lifecycle.readTokens(workspaceId, accountId);
    if (platform === "meta_ads") return { platform, accessToken: tokens.access_token, ...(ajustes.metaAppSecret ? { appSecret: ajustes.metaAppSecret } : {}) };
    return { platform, accessToken: tokens.access_token };
  }

  /** Da de baja la cuenta si la plataforma rechazó el token (Google olvida su token en caché). */
  async function handleFailure(workspaceId: string, platform: AdPlatform, accountId: string, error: unknown): Promise<void> {
    if (platform === "google_ads") {
      if (error instanceof AuthExpiredError) google?.forget(workspaceId, accountId);
      return;
    }
    await lifecycle.handleFailure(workspaceId, accountId, error);
  }

  return { resolve, handleFailure };
}

export type AdsAuth = ReturnType<typeof createAdsAuth>;
