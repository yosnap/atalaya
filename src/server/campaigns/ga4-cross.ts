import type { WorkspaceData } from "../db";
import type { AdCampaignRow } from "../db/repositories/ad-campaigns";
import { CAMPAIGN_TRAFFIC_DIMENSION, CAMPAIGN_TRAFFIC_SEPARATOR } from "../sources/ga4/queries";

export const ATTRIBUTION_WARNING = "Cada fuente atribuye con su propio modelo: GA4 y la plataforma de anuncios no tienen por qué coincidir.";
export const REVENUE_WARNING = "Los ingresos de GA4 están en la moneda de la propiedad de GA4 y no se convierten.";

export interface Ga4Traffic {
  source: string;
  medium: string;
  campaign: string;
  sessions: number;
  conversions: number;
  revenue: number;
}

export interface Ga4CrossRow {
  campaignId: string;
  externalId: string;
  traffic: Ga4Traffic[];
  sessions: number;
  conversions: number;
  revenue: number;
}

export interface Ga4Cross {
  /** Falso si GA4 (módulo `analiticas`) está apagado: no se lee nada y el cruce va vacío. */
  ga4Active: boolean;
  matched: Ga4CrossRow[];
  /** Tráfico de GA4 que no casa con ninguna campaña: se muestra aparte, nunca se reparte. */
  unmatched: Ga4Traffic[];
  warnings: string[];
}

/** Nombre normalizado para casar un UTM con una campaña: minúsculas, sin tildes y con guiones. */
export function normalizeCampaignName(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const claveDe = (c: AdCampaignRow) => [normalizeCampaignName(c.name), normalizeCampaignName(c.externalId)];

/**
 * Cruza el tráfico de GA4 por campaña UTM con las campañas de anuncios, por nombre normalizado o por el id de la
 * campaña usado como UTM. Si dos campañas comparten clave, no se casa con ninguna. Lo que no casa queda «sin cruzar».
 */
export async function crossWithGa4(data: WorkspaceData, siteId: string, range: { from: string; to: string }, campanas: AdCampaignRow[]): Promise<Ga4Cross> {
  if (!(await data.modules.isActive("analiticas", siteId))) {
    return { ga4Active: false, matched: [], unmatched: [], warnings: ["GA4 está apagado para esta web: no hay cruce que mostrar.", ATTRIBUTION_WARNING] };
  }
  const lectura = await data.metrics.query({ siteId, module: "analiticas", source: "ga4", from: range.from, to: range.to });
  const trafico = new Map<string, Ga4Traffic>();
  for (const p of lectura.rows) {
    if (p.dimensionKey !== CAMPAIGN_TRAFFIC_DIMENSION) continue;
    const [source = "", medium = "", campaign = ""] = p.dimensionValue.split(CAMPAIGN_TRAFFIC_SEPARATOR);
    const t = trafico.get(p.dimensionValue) ?? { source, medium, campaign, sessions: 0, conversions: 0, revenue: 0 };
    if (p.metric === "sesiones") t.sessions += p.value;
    else if (p.metric === "eventos_clave") t.conversions += p.value;
    else if (p.metric === "ingresos") t.revenue += p.value;
    trafico.set(p.dimensionValue, t);
  }
  const duenos = new Map<string, AdCampaignRow[]>();
  for (const c of campanas) for (const k of new Set(claveDe(c))) if (k) (duenos.get(k) ?? duenos.set(k, []).get(k)!).push(c);
  const casadas = new Map<string, Ga4CrossRow>();
  const sinCruzar: Ga4Traffic[] = [];
  for (const t of trafico.values()) {
    const candidatas = duenos.get(normalizeCampaignName(t.campaign)) ?? [];
    const unica = candidatas.length === 1 ? candidatas[0]! : undefined;
    if (!unica) {
      sinCruzar.push(t);
      continue;
    }
    const fila = casadas.get(unica.id) ?? { campaignId: unica.id, externalId: unica.externalId, traffic: [], sessions: 0, conversions: 0, revenue: 0 };
    fila.traffic.push(t);
    fila.sessions += t.sessions;
    fila.conversions += t.conversions;
    fila.revenue += t.revenue;
    casadas.set(unica.id, fila);
  }
  const warnings = [ATTRIBUTION_WARNING, REVENUE_WARNING];
  if (sinCruzar.length > 0) warnings.push(`${sinCruzar.length} combinación(es) de GA4 no coinciden con ninguna campaña y quedan sin cruzar.`);
  return { ga4Active: true, matched: [...casadas.values()], unmatched: sinCruzar.sort((a, b) => b.sessions - a.sessions), warnings };
}
