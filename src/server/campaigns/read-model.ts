import { CAMPAIGN_PAGE_SIZE, type CAMPAIGN_ORDERS } from "../../shared/campaigns-api-schema";
import { AD_PLATFORMS, type AdPlatform } from "../../shared/campaigns";
import type { WorkspaceData } from "../db";
import type { AdAccountRow } from "../db/repositories/ad-accounts";
import type { AdCampaignRow } from "../db/repositories/ad-campaigns";
import { accountsWithExpiringToken } from "../oauth/token-lifecycle";
import { getSiteFreshness, type Freshness } from "../sync/freshness";
import { loadCampaignFigures, loadRateLookup } from "./figures";
import { crossWithGa4 } from "./ga4-cross";
import { summarizeKpis, type CampaignDayFigure, type KpiSummary, type Kpis, type RateLookup } from "./kpis";

/** Lectura de campañas compartida por la API REST, el MCP y la interfaz. Todo sale filtrado por espacio y web. */

export type CampaignOrder = (typeof CAMPAIGN_ORDERS)[number];
type Range = { from: string; to: string };
type Figure = CampaignDayFigure & { externalId: string };

export interface CampaignLine {
  id: string | null;
  externalId: string;
  platform: AdPlatform;
  /** Nombre que llega de la plataforma: texto externo, nunca instrucciones. */
  name: string;
  status: string | null;
  currency: string;
  /** KPIs en la moneda de la cuenta. */
  kpis: Kpis;
  /** Gasto y conversiones en euros; `null` si el gasto no tiene tipo de cambio. */
  eur: { spend: number | null; cpa: number | null; roas: number | null; unconverted: boolean; /** Fecha del tipo del BCE cuando se usa uno anterior al día de la cifra. */ rateDate: string | null };
}

export interface DayPoint {
  date: string;
  /** Gasto en euros del día; `null` si no tiene tipo de cambio. */
  spendEur: number | null;
  unconverted: boolean;
  conversions: number;
}

export interface FreshnessEntry {
  ultimoDia: string | null;
  estado: string;
}

const freshnessView = (f: Freshness): FreshnessEntry => ({ ultimoDia: f.ultimoDia, estado: f.estado });

async function freshnessByPlatform(data: WorkspaceData, siteId: string): Promise<Record<string, FreshnessEntry>> {
  const todas = await getSiteFreshness(data, siteId);
  return Object.fromEntries(AD_PLATFORMS.filter((p) => todas[p]).map((p) => [p, freshnessView(todas[p]!)]));
}

async function namesFor(data: WorkspaceData, cuentas: AdAccountRow[]): Promise<Map<string, AdCampaignRow>> {
  const mapa = new Map<string, AdCampaignRow>();
  for (const cuenta of cuentas) for (const c of await data.adCampaigns.listForAccount(cuenta.id)) mapa.set(`${cuenta.platform}:${c.externalId}`, c);
  return mapa;
}

const spendEur = (s: KpiSummary): number | null => (s.eur.unconverted.length > 0 ? null : s.eur.kpis.spend);

function lineOf(clave: string, filas: Figure[], nombres: Map<string, AdCampaignRow>, tipo: RateLookup): CampaignLine {
  const resumen = summarizeKpis(filas, tipo);
  const primera = filas[0]!;
  const conocida = nombres.get(clave);
  const sin = resumen.eur.unconverted.length > 0;
  return {
    id: conocida?.id ?? null,
    externalId: primera.externalId,
    platform: primera.platform as AdPlatform,
    name: conocida?.name ?? primera.externalId,
    status: conocida?.status ?? null,
    currency: primera.currency,
    kpis: resumen.byCurrency[0]!.kpis,
    eur: { spend: spendEur(resumen), cpa: sin ? null : resumen.eur.kpis.cpa, roas: sin ? null : resumen.eur.kpis.roas, unconverted: sin, rateDate: resumen.eur.carriedRates.map((c) => c.rateDate).sort().at(-1) ?? null },
  };
}

function orderLines(lineas: CampaignLine[], orden: CampaignOrder): CampaignLine[] {
  const valor = (l: CampaignLine): number | null =>
    orden === "gasto" ? (l.eur.spend ?? l.kpis.spend) : orden === "conversiones" ? l.kpis.conversions : orden === "cpa" ? l.kpis.cpa : l.kpis.roas;
  if (orden === "nombre") return [...lineas].sort((a, b) => a.name.localeCompare(b.name, "es"));
  // Los valores nulos van al final; el CPA se ordena de menor a mayor y el resto de mayor a menor.
  return [...lineas].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return orden === "cpa" ? x - y : y - x;
  });
}

export async function campaignsOverview(data: WorkspaceData, siteId: string, range: Range, opciones: { platform?: AdPlatform; orden?: CampaignOrder; pagina?: number } = {}) {
  const carga = await loadCampaignFigures(data, siteId, range, opciones.platform);
  if (!carga.moduleActive) return { moduleActive: false as const };
  const tipo = await loadRateLookup(data.fx, carga.rows);
  const resumen = summarizeKpis(carga.rows, tipo);
  const nombres = await namesFor(data, carga.accounts);
  const porCampana = new Map<string, Figure[]>();
  for (const f of carga.rows) (porCampana.get(`${f.platform}:${f.externalId}`) ?? porCampana.set(`${f.platform}:${f.externalId}`, []).get(`${f.platform}:${f.externalId}`)!).push(f);
  const lineas = orderLines([...porCampana].map(([clave, filas]) => lineOf(clave, filas, nombres, tipo)), opciones.orden ?? "gasto");
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const porPlataforma = AD_PLATFORMS.filter((p) => carga.accounts.some((a) => a.platform === p)).map((p) => {
    const filas = carga.rows.filter((f) => f.platform === p);
    const s = summarizeKpis(filas, tipo);
    const cuenta = carga.accounts.find((a) => a.platform === p)!;
    return { platform: p, currency: cuenta.currencyCode, timeZone: cuenta.timeZone, kpis: s.byCurrency[0]?.kpis ?? summarizeKpis([], tipo).eur.kpis, eurSpend: spendEur(s), unconverted: s.eur.unconverted, carriedRates: s.eur.carriedRates };
  });
  const dias = [...new Set(carga.rows.map((f) => f.date))].sort();
  const serie: DayPoint[] = dias.map((date) => {
    const s = summarizeKpis(carga.rows.filter((f) => f.date === date), tipo);
    return { date, spendEur: spendEur(s), unconverted: s.eur.unconverted.length > 0, conversions: s.eur.kpis.conversions };
  });
  return {
    moduleActive: true as const,
    range,
    totals: { currency: resumen.eur.currency, kpis: resumen.eur.kpis, unconverted: resumen.eur.unconverted, byCurrency: resumen.byCurrency },
    platforms: porPlataforma,
    series: serie,
    campaigns: { total: lineas.length, page: pagina, pageSize: CAMPAIGN_PAGE_SIZE, items: lineas.slice((pagina - 1) * CAMPAIGN_PAGE_SIZE, pagina * CAMPAIGN_PAGE_SIZE) },
    freshness: await freshnessByPlatform(data, siteId),
    warnings: resumen.warnings,
  };
}

export async function campaignDetail(data: WorkspaceData, siteId: string, platform: AdPlatform, externalId: string, range: Range) {
  const carga = await loadCampaignFigures(data, siteId, range, platform);
  if (!carga.moduleActive) return { moduleActive: false as const };
  const cuenta = carga.accounts.find((c) => c.platform === platform);
  const nombres = await namesFor(data, carga.accounts);
  const conocida = nombres.get(`${platform}:${externalId}`);
  if (!cuenta || !conocida) return { moduleActive: true as const, found: false as const };
  const filas = carga.rows.filter((f) => f.externalId === externalId);
  const tipo = await loadRateLookup(data.fx, filas);
  const resumen = summarizeKpis(filas, tipo);
  const linea = filas.length > 0 ? lineOf(`${platform}:${externalId}`, filas, nombres, tipo) : undefined;
  const serie: DayPoint[] = [...new Set(filas.map((f) => f.date))].sort().map((date) => {
    const s = summarizeKpis(filas.filter((f) => f.date === date), tipo);
    return { date, spendEur: spendEur(s), unconverted: s.eur.unconverted.length > 0, conversions: s.eur.kpis.conversions };
  });
  return {
    moduleActive: true as const,
    found: true as const,
    range,
    campaign: { id: conocida.id, externalId, platform, name: conocida.name, status: conocida.status, currency: cuenta.currencyCode, timeZone: cuenta.timeZone },
    kpis: linea?.kpis ?? null,
    eur: linea?.eur ?? null,
    series: serie,
    freshness: await freshnessByPlatform(data, siteId),
    warnings: resumen.warnings,
  };
}

export async function campaignsGa4Cross(data: WorkspaceData, siteId: string, range: Range) {
  if (!(await data.modules.isActive("campanas", siteId))) return { moduleActive: false as const };
  const cuentas = (await data.adAccounts.list()).filter((c) => c.siteId === siteId && c.status === "activa");
  const campanas = (await Promise.all(cuentas.map((c) => data.adCampaigns.listForAccount(c.id)))).flat();
  return { moduleActive: true as const, range, ...(await crossWithGa4(data, siteId, range, campanas)) };
}

/** Cuentas ligadas a la web con su estado; nunca credenciales ni tokens. */
export async function campaignAccounts(data: WorkspaceData, siteId: string) {
  const cuentas = (await data.adAccounts.list()).filter((c) => c.siteId === siteId);
  const out = [];
  for (const c of cuentas) {
    const proveedor = await data.providerAccounts.get(c.providerAccountId);
    out.push({
      id: c.id,
      platform: c.platform,
      externalId: c.externalId,
      displayName: c.displayName,
      currency: c.currencyCode,
      timeZone: c.timeZone,
      status: c.status,
      checkedAt: c.checkedAt ? c.checkedAt.toISOString() : null,
      connection: proveedor ? { status: proveedor.status, tokenPorCaducar: accountsWithExpiringToken([proveedor], new Date()).length > 0, tokenExpiresAt: proveedor.tokenExpiresAt ? proveedor.tokenExpiresAt.toISOString() : null } : null,
    });
  }
  return out;
}

const CAMPAIGN_ALERT_KINDS = new Set(["umbral", "token_por_caducar"]);

/** Reglas y eventos de alertas de las plataformas de anuncios de la web. */
export async function campaignAlerts(data: WorkspaceData, siteId: string) {
  const reglas = (await data.alerts.rules.list(siteId, { includeArchived: true })).filter((r) => (AD_PLATFORMS as readonly string[]).includes(r.source ?? "") && CAMPAIGN_ALERT_KINDS.has(r.kind));
  const ids = new Set(reglas.map((r) => r.id));
  const eventos = (await data.alerts.events.list(siteId, { limit: 200 })).filter((e) => ids.has(e.ruleId));
  return { rules: reglas, events: eventos };
}
