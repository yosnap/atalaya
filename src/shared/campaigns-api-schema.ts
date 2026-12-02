import { z } from "zod";
import { externo } from "./analytics-api-schema";
import { adPlatformSchema } from "./campaigns";
import { addDays, dayInZone, isoDay } from "./sync-schema";

export { externo };

export const CAMPAIGNS_MODULE_OFF_WARNING = "El módulo «campanas» está apagado para este espacio o esta web: no hay datos que mostrar.";

/** Rango máximo que admiten las lecturas de campañas. */
export const CAMPAIGN_RANGE_MAX_DAYS = 400;
export const CAMPAIGN_DEFAULT_RANGE_DAYS = 30;

/** Cuántos días hay entre dos días `AAAA-MM-DD`, ambos incluidos. */
export const daysInRange = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export const campaignRangeFields = { from: isoDay.optional(), to: isoDay.optional() };

export function campaignRangeError(r: { from?: string; to?: string }): string | undefined {
  if (r.from && r.to) {
    if (r.from > r.to) return "El día inicial no puede ser posterior al final.";
    if (daysInRange(r.from, r.to) > CAMPAIGN_RANGE_MAX_DAYS) return `El rango no puede pasar de ${CAMPAIGN_RANGE_MAX_DAYS} días.`;
  }
  return undefined;
}

/** Rango efectivo: por defecto, los últimos 30 días completos (hasta ayer, hora de Madrid), nunca más de 400. */
export function resolveCampaignRange(r: { from?: string; to?: string }, ahora: Date = new Date()): { from: string; to: string } {
  const to = r.to ?? addDays(dayInZone(ahora, "web:Europe/Madrid"), -1);
  const from = r.from ?? addDays(to, -(CAMPAIGN_DEFAULT_RANGE_DAYS - 1));
  return { from, to };
}

export const withCampaignRange = <T extends z.ZodRawShape>(forma: T) =>
  z.object({ ...campaignRangeFields, ...forma }).superRefine((q, ctx) => {
    const error = campaignRangeError(q as { from?: string; to?: string });
    if (error) ctx.addIssue({ code: "custom", path: ["from"], message: error });
  });

export const CAMPAIGN_ORDERS = ["gasto", "conversiones", "cpa", "roas", "nombre"] as const;
export const CAMPAIGN_PAGE_SIZE = 25;

export const campaignsQuerySchema = withCampaignRange({
  orden: z.enum(CAMPAIGN_ORDERS).default("gasto"),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const campaignRangeQuerySchema = withCampaignRange({});
export const platformParamSchema = adPlatformSchema;
