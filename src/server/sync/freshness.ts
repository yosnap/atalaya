import type { WorkspaceData } from "../db";
import { SOURCE_LAG_DAYS, addDays, dayInZone, isLaggedSource } from "../../shared/sync-schema";

export const FRESHNESS_STATES = ["al_dia", "desfasado", "sin_datos", "error", "desconectada"] as const;
export type FreshnessState = (typeof FRESHNESS_STATES)[number];

/** Gravedad de cada estado de frescura: la única escala, para que listado, ficha y portada no se separen. */
export const PESO_FRESCURA: Record<FreshnessState, number> = { al_dia: 0, sin_datos: 1, desfasado: 2, error: 3, desconectada: 4 };

export interface Freshness {
  /** Último día con datos (`AAAA-MM-DD`), o `null` si la fuente no tiene filas. */
  ultimoDia: string | null;
  ultimaLecturaOk: Date | null;
  estado: FreshnessState;
}

export interface FreshnessInput {
  source: string;
  /** Zona del día de la fuente (zona de la propiedad de GA4, PT en Search Console, UTC en el resto). */
  dayBasis: string | null;
  lastDay: string | null;
  lastOkAt: Date | null;
  connectionStatus: string;
  lastErrorCode: string | null;
  now: Date;
}

/** Último día que ya debería estar leído: hoy en la base de día de la fuente menos su retraso fijo. */
export function expectedLastDay(source: string, dayBasis: string | null, now: Date): string {
  const retraso = isLaggedSource(source) ? SOURCE_LAG_DAYS[source] : 1;
  return addDays(dayInZone(now, dayBasis), -retraso);
}

/**
 * Estado único de frescura de una fuente de una web. Todo consumidor (API, MCP, interfaz) pasa por aquí.
 * Precedencia: `desconectada` (conexión en error o revocada), `error` (el último intento falló),
 * `sin_datos` (sin filas) y, con datos, `al_dia` o `desfasado` según el último día esperado.
 */
export function computeFreshness(entrada: FreshnessInput): Freshness {
  const base = { ultimoDia: entrada.lastDay, ultimaLecturaOk: entrada.lastOkAt };
  if (entrada.connectionStatus === "error" || entrada.connectionStatus === "revoked") return { ...base, estado: "desconectada" };
  if (entrada.lastErrorCode) return { ...base, estado: "error" };
  if (!entrada.lastDay) return { ...base, estado: "sin_datos" };
  const esperado = expectedLastDay(entrada.source, entrada.dayBasis, entrada.now);
  return { ...base, estado: entrada.lastDay >= esperado ? "al_dia" : "desfasado" };
}

type Conexiones = Awaited<ReturnType<WorkspaceData["connections"]["list"]>>;

function freshnessOfConnections(conexiones: Conexiones, ultimosDias: Map<string, string>, now: Date): Record<string, Freshness> {
  return Object.fromEntries(
    conexiones.map((c) => [
      c.source,
      computeFreshness({
        source: c.source,
        dayBasis: c.dayBasis,
        lastDay: ultimosDias.get(c.source) ?? null,
        lastOkAt: c.lastOkAt,
        connectionStatus: c.status,
        lastErrorCode: c.lastErrorCode,
        now,
      }),
    ]),
  );
}

/** Frescura de cada fuente conectada de una web. */
export async function getSiteFreshness(data: WorkspaceData, siteId: string, now = new Date()): Promise<Record<string, Freshness>> {
  const [conexiones, ultimosDias] = await Promise.all([data.connections.list(siteId), data.metrics.lastDayBySource(siteId)]);
  return freshnessOfConnections(conexiones, ultimosDias, now);
}

/** Frescura de varias webs con dos consultas en total, sin importar cuántas sean. Las webs sin conexiones salen vacías. */
export async function getSitesFreshness(data: WorkspaceData, siteIds: string[], now = new Date()): Promise<Map<string, Record<string, Freshness>>> {
  const resultado = new Map<string, Record<string, Freshness>>(siteIds.map((id) => [id, {}]));
  if (siteIds.length === 0) return resultado;
  const [conexiones, ultimosDias] = await Promise.all([data.connections.list(), data.metrics.lastDayBySites(siteIds)]);
  const porWeb = new Map<string, Conexiones>();
  for (const c of conexiones) {
    if (!resultado.has(c.siteId)) continue;
    porWeb.set(c.siteId, [...(porWeb.get(c.siteId) ?? []), c]);
  }
  for (const [siteId, lista] of porWeb) resultado.set(siteId, freshnessOfConnections(lista, ultimosDias.get(siteId) ?? new Map(), now));
  return resultado;
}
