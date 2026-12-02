import type { AdPlatform } from "../../../shared/campaigns";
import type { Env } from "../../env";

export interface AdPlatformStatus {
  platform: AdPlatform;
  enabled: boolean;
  /** Motivo concreto y sin valores cuando la plataforma está desactivada. */
  reason?: string;
}

type AdsEnv = Pick<
  Env,
  "GOOGLE_ADS_DEVELOPER_TOKEN" | "GOOGLE_CLIENT_ID" | "GOOGLE_READ_CLIENT_ID" | "META_APP_ID" | "META_APP_SECRET" | "TIKTOK_APP_ID" | "TIKTOK_APP_SECRET"
>;

/** Qué plataformas de anuncios están configuradas. Sin sus variables quedan desactivadas, sin fallar el arranque. */
export function adPlatformStatuses(env: AdsEnv): AdPlatformStatus[] {
  return [
    !env.GOOGLE_ADS_DEVELOPER_TOKEN
      ? { platform: "google_ads", enabled: false, reason: "Falta GOOGLE_ADS_DEVELOPER_TOKEN." }
      : !env.GOOGLE_READ_CLIENT_ID && !env.GOOGLE_CLIENT_ID
        ? { platform: "google_ads", enabled: false, reason: "Falta el cliente OAuth de Google (GOOGLE_CLIENT_ID o GOOGLE_READ_CLIENT_ID)." }
        : { platform: "google_ads", enabled: true },
    env.META_APP_ID && env.META_APP_SECRET
      ? { platform: "meta_ads", enabled: true }
      : { platform: "meta_ads", enabled: false, reason: "Faltan META_APP_ID y META_APP_SECRET." },
    env.TIKTOK_APP_ID && env.TIKTOK_APP_SECRET
      ? { platform: "tiktok_ads", enabled: true }
      : { platform: "tiktok_ads", enabled: false, reason: "Faltan TIKTOK_APP_ID y TIKTOK_APP_SECRET." },
  ];
}

export function isAdPlatformEnabled(env: AdsEnv, platform: AdPlatform): boolean {
  return adPlatformStatuses(env).find((estado) => estado.platform === platform)?.enabled ?? false;
}
