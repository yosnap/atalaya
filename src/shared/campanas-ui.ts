import { z } from "zod";
import { AD_PLATFORMS, type AdPlatform } from "./campaigns";
import { CAMPAIGN_ORDERS } from "./campaigns-api-schema";
import type { SeccionUi } from "./alertas-ui";

/** Contrato de interfaz de campañas: rangos y plataformas con nombres en español y URLs amigables. */

export const RANGOS_CAMPANAS = ["7-dias", "30-dias", "90-dias"] as const;
export type RangoCampanas = (typeof RANGOS_CAMPANAS)[number];
export const DIAS_RANGO: Record<RangoCampanas, number> = { "7-dias": 7, "30-dias": 30, "90-dias": 90 };
export const ETIQUETA_RANGO: Record<RangoCampanas, string> = { "7-dias": "Últimos 7 días", "30-dias": "Últimos 30 días", "90-dias": "Últimos 90 días" };

/** Segmento de URL de cada plataforma. */
export const SEGMENTO_PLATAFORMA: Record<AdPlatform, string> = { google_ads: "google-ads", meta_ads: "meta", tiktok_ads: "tiktok" };
export const PLATAFORMA_DE_SEGMENTO: Record<string, AdPlatform> = Object.fromEntries(AD_PLATFORMS.map((p) => [SEGMENTO_PLATAFORMA[p], p]));
export const ETIQUETA_PLATAFORMA: Record<AdPlatform, string> = { google_ads: "Google Ads", meta_ads: "Meta Ads", tiktok_ads: "TikTok Ads" };

export const busquedaCampanasSchema = z.object({
  rango: z.enum(RANGOS_CAMPANAS).optional().catch(undefined),
  orden: z.enum(CAMPAIGN_ORDERS).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
export type BusquedaCampanas = z.infer<typeof busquedaCampanasSchema>;

export const busquedaRangoSchema = busquedaCampanasSchema.pick({ rango: true });

export const ETIQUETA_ORDEN: Record<(typeof CAMPAIGN_ORDERS)[number], string> = { gasto: "Mayor gasto", conversiones: "Más conversiones", cpa: "Menor CPA", roas: "Mayor ROAS", nombre: "Nombre" };

export const ESTADOS_CAMPANA_UI = ["activa", "pausada", "terminada", "otra"] as const;
export const ETIQUETA_ESTADO_CAMPANA: Record<string, string> = { activa: "Activa", pausada: "Pausada", terminada: "Terminada", otra: "Otro estado" };
export const ETIQUETA_ESTADO_CUENTA: Record<string, string> = { activa: "Activa", error: "Con error", revocada: "Revocada", sin_acceso: "Sin acceso", retirada: "Retirada" };

export type CampanasSeccionUi = SeccionUi;
