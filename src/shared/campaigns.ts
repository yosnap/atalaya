import { z } from "zod";

/** Plataformas de anuncios que lee el módulo de campañas. Coinciden con la fuente de `connection` y de `metric_daily`. */
export const AD_PLATFORMS = ["google_ads", "meta_ads", "tiktok_ads"] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];
export const adPlatformSchema = z.enum(AD_PLATFORMS, { error: `La plataforma debe ser una de: ${AD_PLATFORMS.join(", ")}` });

export const AD_ACCOUNT_STATUSES = ["activa", "sin_acceso", "retirada"] as const;
export type AdAccountStatus = (typeof AD_ACCOUNT_STATUSES)[number];

export const AD_CAMPAIGN_STATUSES = ["activa", "pausada", "terminada", "otra"] as const;
export type AdCampaignStatus = (typeof AD_CAMPAIGN_STATUSES)[number];

/** Métricas diarias por campaña (`metric_daily`, módulo `campanas`, `dimension_key = campaign`). */
export const CAMPAIGN_METRICS = ["gasto", "impresiones", "clics", "conversiones", "valor_conversiones"] as const;
export type CampaignMetric = (typeof CAMPAIGN_METRICS)[number];
export const CAMPAIGN_DIMENSION_KEY = "campaign";

/** Formato del identificador externo de cuenta por plataforma. */
export const EXTERNAL_ID_PATTERNS: Record<AdPlatform, RegExp> = {
  google_ads: /^[0-9]{10}$/,
  meta_ads: /^act_[0-9]{1,20}$/,
  tiktok_ads: /^[0-9]{1,24}$/,
};

/** Moneda ISO 4217 en mayúsculas. */
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, "La moneda debe ser un código ISO 4217 de tres letras mayúsculas.");

/** Moneda en la que se suman las cifras de todas las plataformas. */
export const REPORTING_CURRENCY = "EUR";

/** Cabecera de un nombre externo (cuenta o campaña): acotado, sin saltos de línea. */
export const EXTERNAL_NAME_MAX = 300;
export function boundExternalName(valor: string): string {
  let limpio = "";
  for (const caracter of valor) {
    const codigo = caracter.codePointAt(0) ?? 0;
    limpio += codigo < 32 || codigo === 127 ? " " : caracter;
  }
  return limpio.replace(/ {2,}/g, " ").trim().slice(0, EXTERNAL_NAME_MAX);
}

/** Base de día de una cuenta de anuncios: los días siguen la zona de la cuenta y la lectura distingue su moneda. */
export const adsDayBasis = (zona: string, moneda: string): string => `ads:${zona}:${moneda}`;

/** Zona y moneda de una base de día de anuncios; `undefined` si no tiene ese formato. */
export function parseAdsDayBasis(base: string | null | undefined): { timeZone: string; currency: string } | undefined {
  const partes = base?.split(":");
  if (partes?.length !== 3 || partes[0] !== "ads" || !partes[1] || !partes[2]) return undefined;
  return { timeZone: partes[1], currency: partes[2] };
}
