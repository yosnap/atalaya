import { externo } from "../../shared/analytics-api-schema";
import { SEO_ISSUE_SEVERITIES, type SeoIssueSeverity } from "../../shared/seo";
import { addDays, dayInZone } from "../../shared/sync-schema";
import type { WorkspaceData } from "../db";
import type { SeoAuditSummary, SeoKeywordSummary } from "../db/repositories/seo";
import type { SeoIssueSummary } from "../db/repositories/seo-issues";
import type { SeoRankRow } from "../db/repositories/seo-ranks";
import { CRUX_SOURCE } from "../sources/crux/reader";
import { PAGESPEED_SOURCE } from "../sources/pagespeed/run";
import { INSPECTION_SOURCE } from "../sources/search-console/inspection";
import { SITEMAPS_SOURCE } from "../sources/search-console/sitemaps";

/**
 * Modelo de lectura del módulo SEO: un solo sitio que comparten la API REST, el MCP y las pantallas. Lo que
 * viene de fuera (palabras clave, direcciones, texto de las páginas auditadas, rutas de sitemaps) sale solo bajo
 * `datosExternos`. Nunca sale una credencial: este módulo no las lee.
 */

const iso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);
const hoyMadrid = (ahora: Date) => dayInZone(ahora, "web:Europe/Madrid");

/** Rango pedido o, por omisión, los últimos `dias` días hasta hoy en Madrid. */
export function seoRange(entrada: { from?: string; to?: string }, ahora: Date, dias = 28): { from: string; to: string } {
  const to = entrada.to ?? hoyMadrid(ahora);
  return { from: entrada.from ?? addDays(to, -(dias - 1)), to };
}

export const serializeKeyword = (k: SeoKeywordSummary) => ({
  id: k.id,
  siteId: k.siteId,
  locationCode: k.locationCode,
  languageCode: k.languageCode,
  device: k.device,
  active: k.active,
  createdAt: k.createdAt.toISOString(),
  ...externo({ keyword: k.keyword }),
});

export const serializeAudit = (a: SeoAuditSummary) => ({
  id: a.id,
  siteId: a.siteId,
  status: a.status,
  maxPages: a.maxPages,
  javascript: a.javascript,
  pagesCrawled: a.pagesCrawled,
  healthScore: a.healthScore,
  costUsd: a.costUsd,
  requestedAt: a.requestedAt.toISOString(),
  finishedAt: iso(a.finishedAt),
  errorCode: a.errorCode,
});

export const serializeIssue = (i: SeoIssueSummary) => ({
  id: i.publicId,
  siteId: i.siteId,
  checkCode: i.checkCode,
  severity: i.severity,
  status: i.status,
  firstSeenAt: i.firstSeenAt.toISOString(),
  lastSeenAt: i.lastSeenAt.toISOString(),
  resolvedAt: iso(i.resolvedAt),
  ...externo({ url: i.url, detail: i.detail }),
});

export const serializeRank = (r: SeoRankRow) => ({
  keywordId: r.keywordId,
  date: r.date,
  position: r.position,
  serpFeatures: r.serpFeatures,
  ...externo({ url: r.url }),
});

export interface CwvPoint {
  device: string;
  lcp: number | null;
  inp: number | null;
  cls: number | null;
  date: string;
}

/** Último valor de Core Web Vitals (CrUX) por dispositivo; sin lectura, la lista sale vacía. */
export async function latestCwv(data: WorkspaceData, siteId: string, ahora: Date): Promise<CwvPoint[]> {
  const to = hoyMadrid(ahora);
  const lectura = await data.metrics.query({ siteId, module: "seo", source: CRUX_SOURCE, from: addDays(to, -45), to });
  const porDispositivo = new Map<string, CwvPoint>();
  for (const fila of [...lectura.rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const actual = porDispositivo.get(fila.dimensionValue) ?? { device: fila.dimensionValue, lcp: null, inp: null, cls: null, date: fila.date };
    if (fila.metric === "lcp_p75") actual.lcp = fila.value;
    else if (fila.metric === "inp_p75") actual.inp = fila.value;
    else if (fila.metric === "cls_p75") actual.cls = fila.value;
    actual.date = fila.date;
    porDispositivo.set(fila.dimensionValue, actual);
  }
  return [...porDispositivo.values()];
}

/** Medidas de laboratorio (PageSpeed) más recientes por página. */
export async function latestPageSpeed(data: WorkspaceData, siteId: string, ahora: Date) {
  const to = hoyMadrid(ahora);
  const lectura = await data.metrics.query({ siteId, module: "seo", source: PAGESPEED_SOURCE, from: addDays(to, -30), to });
  const paginas = new Map<string, { date: string; metrics: Record<string, number> }>();
  for (const f of [...lectura.rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = paginas.get(f.dimensionValue) ?? { date: f.date, metrics: {} };
    p.metrics[f.metric] = f.value;
    p.date = f.date;
    paginas.set(f.dimensionValue, p);
  }
  return [...paginas].map(([url, p]) => ({ date: p.date, metrics: p.metrics, ...externo({ url }) }));
}

/** Totales diarios de Search Console (sin dimensión) y sus 10 mejores consultas y páginas del rango. */
export async function searchConsoleView(data: WorkspaceData, siteId: string, rango: { from: string; to: string }) {
  const lectura = await data.metrics.query({ siteId, module: "seo", sharedSource: true, source: "search_console", from: rango.from, to: rango.to });
  const diario = new Map<string, { date: string; clicks: number; impressions: number }>();
  const consultas = new Map<string, { clicks: number; impressions: number }>();
  const paginas = new Map<string, { clicks: number; impressions: number }>();
  for (const f of lectura.rows) {
    if (f.metric !== "clics" && f.metric !== "impresiones") continue;
    if (f.dimensionKey === "") {
      const d = diario.get(f.date) ?? { date: f.date, clicks: 0, impressions: 0 };
      if (f.metric === "clics") d.clicks += f.value;
      else d.impressions += f.value;
      diario.set(f.date, d);
      continue;
    }
    const destino = f.dimensionKey === "consulta" ? consultas : f.dimensionKey === "pagina" ? paginas : undefined;
    if (!destino || f.dimensionValue === "(otros)") continue;
    const a = destino.get(f.dimensionValue) ?? { clicks: 0, impressions: 0 };
    if (f.metric === "clics") a.clicks += f.value;
    else a.impressions += f.value;
    destino.set(f.dimensionValue, a);
  }
  const mejores = (m: Map<string, { clicks: number; impressions: number }>) =>
    [...m].sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions).slice(0, 10).map(([valor, v]) => ({ ...v, ...externo({ value: valor }) }));
  const dias = [...diario.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    moduleActive: lectura.moduleActive,
    days: dias,
    totals: dias.reduce((t, d) => ({ clicks: t.clicks + d.clicks, impressions: t.impressions + d.impressions }), { clicks: 0, impressions: 0 }),
    topQueries: mejores(consultas),
    topPages: mejores(paginas),
  };
}

/** Sitemaps de Search Console (última lectura) y cuántas URLs de problemas están indexadas o no. */
export async function indexingView(data: WorkspaceData, siteId: string, ahora: Date) {
  const to = hoyMadrid(ahora);
  const desde = addDays(to, -30);
  const [mapas, inspeccion] = await Promise.all([
    data.metrics.query({ siteId, module: "seo", source: SITEMAPS_SOURCE, from: desde, to }),
    data.metrics.query({ siteId, module: "seo", source: INSPECTION_SOURCE, metric: "indexada", from: desde, to }),
  ]);
  const ultimo = [...mapas.rows].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
  const sitemaps = new Map<string, Record<string, number>>();
  for (const f of mapas.rows) {
    if (f.date !== ultimo) continue;
    const m = sitemaps.get(f.dimensionValue) ?? {};
    m[f.metric] = f.value;
    sitemaps.set(f.dimensionValue, m);
  }
  const ultimaInspeccion = new Map<string, { date: string; indexed: boolean }>();
  for (const f of [...inspeccion.rows].sort((a, b) => a.date.localeCompare(b.date))) ultimaInspeccion.set(f.dimensionValue, { date: f.date, indexed: f.value === 1 });
  return {
    sitemapsDate: ultimo ?? null,
    sitemaps: [...sitemaps].map(([path, m]) => ({ metrics: m, ...externo({ path }) })),
    inspections: [...ultimaInspeccion].map(([url, v]) => ({ ...v, ...externo({ url }) })),
  };
}

export interface SeoSummary {
  issues: Record<SeoIssueSeverity, number>;
  activeKeywords: number;
  rankedKeywords: number;
  averagePosition: number | null;
  rankDate: string | null;
  lastAudit: ReturnType<typeof serializeAudit> | null;
  activeAudit: ReturnType<typeof serializeAudit> | null;
  cwv: CwvPoint[];
  searchConsole: { clicks: number; impressions: number; from: string; to: string };
  auditMode: string;
}

/** Resumen de una web: problemas abiertos, posiciones, última auditoría, Core Web Vitals y Search Console a 28 días. */
export async function seoSummary(data: WorkspaceData, siteId: string, ahora: Date = new Date()): Promise<SeoSummary> {
  const rango = seoRange({}, ahora);
  const [issues, keywords, audits, activa, cwv, gsc, ajustes, ranks] = await Promise.all([
    data.seoIssues.openCounts(siteId),
    data.seo.listKeywords(siteId),
    data.seo.listAudits(siteId, 1),
    data.seo.activeAudit(siteId),
    latestCwv(data, siteId, ahora),
    searchConsoleView(data, siteId, rango),
    data.seo.getSiteSetting(siteId),
    data.seoRanks.list(siteId, addDays(rango.to, -7), rango.to, 2000),
  ]);
  const activas = new Set(keywords.filter((k) => k.active).map((k) => k.id));
  const rankDate = ranks.find((r) => activas.has(r.keywordId))?.date ?? null;
  const delDia = ranks.filter((r) => r.date === rankDate && activas.has(r.keywordId));
  const conPosicion = delDia.filter((r) => r.position !== null);
  return {
    issues: Object.fromEntries(SEO_ISSUE_SEVERITIES.map((g) => [g, issues[g] ?? 0])) as Record<SeoIssueSeverity, number>,
    activeKeywords: activas.size,
    rankedKeywords: conPosicion.length,
    averagePosition: conPosicion.length > 0 ? Math.round((conPosicion.reduce((t, r) => t + (r.position ?? 0), 0) / conPosicion.length) * 10) / 10 : null,
    rankDate,
    lastAudit: audits[0] ? serializeAudit(audits[0]) : null,
    activeAudit: activa ? serializeAudit(activa) : null,
    cwv,
    searchConsole: { ...gsc.totals, ...rango },
    auditMode: ajustes.auditMode,
  };
}
