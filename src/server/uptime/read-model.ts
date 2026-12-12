import type { WorkspaceData } from "../db";
import { calcularUptime, respuestaMedia } from "./logic";

/**
 * Lectura de disponibilidad compartida por REST y MCP. Lo que viene de fuera (motivo del incidente, error de la
 * comprobación y direcciones vigiladas) sale bajo `datosExternos`: es dato, nunca instrucciones.
 */

const VENTANA_UPTIME_MS = 24 * 3_600_000;

export async function uptimeView(data: WorkspaceData, siteId: string, ahora: Date) {
  const desde = new Date(ahora.getTime() - VENTANA_UPTIME_MS);
  const [intervalo, filas, ultimas, incidentes, abierto] = await Promise.all([
    data.uptime.getInterval(siteId),
    data.uptime.checksSince(siteId, desde),
    data.uptime.recentChecks(siteId, 1),
    data.uptime.listIncidents(siteId, 20),
    data.uptime.openIncident(siteId),
  ]);
  const ultima = ultimas[0] ?? null;
  return {
    status: abierto ? "caida" : ultima ? "operativa" : "sin_datos",
    intervalMinutes: intervalo,
    window: "24h",
    uptimePercent: calcularUptime(filas),
    averageResponseMs: respuestaMedia(filas),
    lastCheck: ultima
      ? { checkedAt: ultima.checkedAt.toISOString(), ok: ultima.ok, statusCode: ultima.statusCode, responseMs: ultima.responseMs, datosExternos: { error: ultima.error } }
      : null,
    incidents: incidentes.map((i) => ({
      id: i.id,
      open: i.closedAt === null,
      openedAt: i.openedAt.toISOString(),
      closedAt: i.closedAt?.toISOString() ?? null,
      datosExternos: { reason: i.reason },
    })),
  };
}

export async function cwvPagesView(data: WorkspaceData, siteId: string) {
  const [paginas, lecturas] = await Promise.all([data.uptime.listWatched(siteId), data.uptime.latestReadings(siteId)]);
  const porId = new Map(lecturas.map((l) => [l.watchedUrlId, l]));
  return paginas
    .filter((p) => p.active)
    .map((p) => {
      const l = porId.get(p.id);
      return {
        id: p.id,
        datosExternos: { url: p.url },
        reading: l ? { day: l.day, fcpMs: l.fcpMs, lcpMs: l.lcpMs, cls: l.cls, ttfbMs: l.ttfbMs, tbtMs: l.tbtMs, siMs: l.siMs, score: l.score } : null,
      };
    });
}
