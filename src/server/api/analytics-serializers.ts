import { externo } from "../../shared/analytics-api-schema";
import type { WorkspaceData } from "../db";
import type { AlertEvent, AlertRule, Annotation, Goal } from "../db/repositories/alerts";
import type { ConnectionSummary } from "../db/repositories/connections";
import type { GtmFindingSummary } from "../db/repositories/gtm-findings";
import type { SiteKeyPageSummary } from "../db/repositories/site-key-pages";
import type { TagCheckSummary } from "../db/repositories/tag-checks";
import { getSiteFreshness, getSitesFreshness, type Freshness } from "../sync/freshness";

/**
 * Cómo salen los datos del módulo de analíticas por la API REST y el MCP. Un solo sitio para ambos: lo que
 * viene de fuera (nombres de GTM, hallazgos de páginas, recursos de CRMDev o de los proveedores, anotaciones,
 * valores de dimensiones) sale únicamente bajo `datosExternos`. Las conexiones salen con columnas explícitas:
 * nunca se vuelca la fila entera y las credenciales no están ni en el resumen que se serializa.
 */

const iso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);

export function serializeFreshness(frescura: Freshness) {
  return { ultimoDia: frescura.ultimoDia, ultimaLecturaOk: iso(frescura.ultimaLecturaOk), estado: frescura.estado };
}

const serializeSiteFreshness = (porFuente: Record<string, Freshness>) =>
  Object.fromEntries(Object.entries(porFuente).map(([fuente, frescura]) => [fuente, serializeFreshness(frescura)]));

export async function freshnessOf(data: WorkspaceData, siteId: string, ahora?: Date) {
  return serializeSiteFreshness(await getSiteFreshness(data, siteId, ahora));
}

/** Frescura serializada de varias webs en dos consultas; las webs sin conexiones salen con un objeto vacío. */
export async function freshnessOfSites(data: WorkspaceData, siteIds: string[], ahora?: Date): Promise<Map<string, ReturnType<typeof serializeSiteFreshness>>> {
  const porWeb = await getSitesFreshness(data, siteIds, ahora);
  return new Map([...porWeb].map(([id, porFuente]) => [id, serializeSiteFreshness(porFuente)]));
}

interface MetricLike {
  siteId: string;
  module: string;
  source: string;
  metric: string;
  dimensionKey: string;
  dimensionValue: string;
  date: string;
  value: number;
  loadedAt: Date;
}

export const serializeMetric = (fila: MetricLike) => ({
  siteId: fila.siteId,
  module: fila.module,
  source: fila.source,
  metric: fila.metric,
  dimensionKey: fila.dimensionKey,
  date: fila.date,
  value: fila.value,
  loadedAt: fila.loadedAt.toISOString(),
  ...externo({ dimensionValue: fila.dimensionValue }),
});

export const serializeConnection = (c: ConnectionSummary) => ({
  id: c.id,
  siteId: c.siteId,
  source: c.source,
  status: c.status,
  dayBasis: c.dayBasis,
  lastOkAt: iso(c.lastOkAt),
  lastErrorCode: c.lastErrorCode,
  hasCredentials: c.hasCredentials,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
  ...externo({ resourceId: c.resourceId, resourceLabel: c.resourceLabel, resourceMeta: c.resourceMeta }),
});

export const serializeFinding = (f: GtmFindingSummary) => ({
  id: f.id,
  code: f.code,
  element: f.element,
  severity: f.severity,
  firstDetectedAt: f.firstDetectedAt.toISOString(),
  lastDetectedAt: f.lastDetectedAt.toISOString(),
  resolved: f.resolved,
  resolvedAt: iso(f.resolvedAt),
  ...externo(f.datosExternos),
});

export const serializeTagCheck = (c: TagCheckSummary) => ({
  id: c.id,
  url: c.url,
  checkedAt: c.checkedAt.toISOString(),
  httpStatus: c.httpStatus,
  durationMs: c.durationMs,
  mode: c.mode,
  // Cada hallazgo ya lleva su `datosExternos`: el texto de la página no sale en ningún otro campo.
  findings: c.findings,
});

export const serializeKeyPage = (p: SiteKeyPageSummary) => ({ id: p.id, url: p.url, createdAt: p.createdAt.toISOString() });

export const serializeGoal = (g: Goal) => ({
  id: g.id,
  siteId: g.siteId,
  source: g.source,
  metric: g.metric,
  aggregation: g.aggregation,
  period: g.period,
  direction: g.direction,
  target: g.target,
  state: g.state,
  createdAt: g.createdAt.toISOString(),
  updatedAt: g.updatedAt.toISOString(),
});

export const serializeRule = (r: AlertRule) => ({
  id: r.id,
  siteId: r.siteId,
  kind: r.kind,
  builtin: r.builtin,
  state: r.state,
  source: r.source,
  metric: r.metric,
  operator: r.operator,
  threshold: r.threshold,
  direction: r.direction,
  percent: r.percent,
  windowDays: r.windowDays,
  goalId: r.goalId,
  campaignId: r.campaignId,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export const serializeEvent = (e: AlertEvent) => ({
  id: e.id,
  siteId: e.siteId,
  ruleId: e.ruleId,
  state: e.state,
  code: e.code,
  values: e.values,
  periodEvaluated: e.periodEvaluated,
  createdAt: e.createdAt.toISOString(),
  resolvedAt: iso(e.resolvedAt),
  seenAt: iso(e.seenAt),
});

export const serializeAnnotation = (a: Annotation) => ({
  id: a.id,
  siteId: a.siteId,
  date: a.date,
  kind: a.kind,
  state: a.state,
  createdAt: a.createdAt.toISOString(),
  ...externo({ text: a.text }),
});

/** Resumen de una web: frescura por fuente, alertas, hallazgos de GTM y estado de las etiquetas. */
export async function buildSummary(data: WorkspaceData, siteId: string, ahora?: Date) {
  const [frescura, eventos, hallazgos, comprobaciones] = await Promise.all([
    freshnessOf(data, siteId, ahora),
    data.alerts.events.list(siteId, { state: "abierta", limit: 500 }),
    data.gtmFindings.list(siteId),
    data.tagChecks.latest(siteId),
  ]);
  const porGravedad: Record<string, number> = {};
  for (const h of hallazgos) porGravedad[h.severity] = (porGravedad[h.severity] ?? 0) + 1;
  return {
    siteId,
    freshness: frescura,
    alerts: { open: eventos.length, unseen: eventos.filter((e) => e.seenAt === null).length },
    gtm: { openFindings: hallazgos.length, bySeverity: porGravedad },
    tagChecks: { pages: comprobaciones.length, pagesWithFindings: comprobaciones.filter((c) => c.findings.length > 0).length },
  };
}
