import { externo } from "../../shared/campaigns-api-schema";
import type { campaignAccounts, campaignAlerts, campaignsOverview, CampaignLine } from "../campaigns/read-model";
import { serializeEvent, serializeRule } from "./analytics-serializers";
import type { Ga4Cross } from "../campaigns/ga4-cross";

/**
 * Cómo salen las campañas por la API REST y el MCP. Los nombres de campaña y de cuenta vienen de las plataformas:
 * salen solo bajo `datosExternos`. Nunca se serializa una fila entera de cuenta ni de proveedor: sin credenciales.
 */

export const serializeCampaignLine = (l: CampaignLine) => ({
  id: l.id,
  externalId: l.externalId,
  platform: l.platform,
  status: l.status,
  currency: l.currency,
  kpis: l.kpis,
  eur: l.eur,
  ...externo({ name: l.name }),
});

type Overview = Extract<Awaited<ReturnType<typeof campaignsOverview>>, { moduleActive: true }>;

export const serializeOverview = (o: Overview) => ({
  range: o.range,
  totals: o.totals,
  platforms: o.platforms,
  series: o.series,
  campaigns: { ...o.campaigns, items: o.campaigns.items.map(serializeCampaignLine) },
  freshness: o.freshness,
  warnings: o.warnings,
});

export const serializeGa4Cross = (c: Ga4Cross & { range: { from: string; to: string } }) => ({
  range: c.range,
  ga4Active: c.ga4Active,
  matched: c.matched.map((m) => ({ campaignId: m.campaignId, externalId: m.externalId, sessions: m.sessions, conversions: m.conversions, revenue: m.revenue, ...externo({ traffic: m.traffic }) })),
  unmatched: externo(c.unmatched),
  warnings: c.warnings,
});

export const serializeAccount = (a: Awaited<ReturnType<typeof campaignAccounts>>[number]) => ({
  id: a.id,
  platform: a.platform,
  externalId: a.externalId,
  currency: a.currency,
  timeZone: a.timeZone,
  status: a.status,
  checkedAt: a.checkedAt,
  connection: a.connection,
  ...externo({ displayName: a.displayName }),
});

export const serializeAlertsView = (a: Awaited<ReturnType<typeof campaignAlerts>>) => ({
  rules: a.rules.map(serializeRule),
  events: a.events.map(serializeEvent),
});
