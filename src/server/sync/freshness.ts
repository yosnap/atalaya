import type { WorkspaceData } from "../db";
import { SOURCE_LAG_DAYS, addDays, dayInZone, isLaggedSource } from "../../shared/sync-schema";

export const FRESHNESS_STATES = ["al_dia", "desfasado", "sin_datos", "error", "desconectada"] as const;
export type FreshnessState = (typeof FRESHNESS_STATES)[number];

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

/** Frescura de cada fuente conectada de una web. */
export async function getSiteFreshness(data: WorkspaceData, siteId: string, now = new Date()): Promise<Record<string, Freshness>> {
  const [conexiones, ultimosDias] = await Promise.all([data.connections.list(siteId), data.metrics.lastDayBySource(siteId)]);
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
