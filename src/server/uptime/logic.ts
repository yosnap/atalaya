import { RANGOS_UPTIME, UPTIME_FALLOS_PARA_INCIDENTE, type RangoUptime } from "../../shared/disponibilidad";

export interface ComprobacionResumida {
  checkedAt: Date;
  ok: boolean;
  responseMs: number | null;
  confirmation?: boolean;
}

export type DecisionIncidente = "nada" | "confirmar" | "abrir" | "cerrar";

/**
 * Decide qué hacer tras guardar una comprobación. `recientes` va de la más reciente a la más antigua e incluye la
 * que acaba de guardarse. Las de confirmación no cuentan en la racha: solo la confirman.
 * - Con incidente abierto, la primera respuesta correcta lo cierra.
 * - Sin incidente, tres fallos seguidos piden una comprobación de confirmación; si esta también falla, se abre.
 */
export function decidirIncidente(recientes: readonly ComprobacionResumida[], hayIncidenteAbierto: boolean): DecisionIncidente {
  const ultima = recientes[0];
  if (!ultima) return "nada";
  if (hayIncidenteAbierto) return ultima.ok ? "cerrar" : "nada";
  if (ultima.ok) return "nada";
  if (ultima.confirmation) return "abrir";
  let seguidos = 0;
  for (const c of recientes) {
    if (c.confirmation) continue;
    if (c.ok) break;
    seguidos += 1;
  }
  return seguidos >= UPTIME_FALLOS_PARA_INCIDENTE ? "confirmar" : "nada";
}

/** Porcentaje de comprobaciones correctas (0 a 100, un decimal) sobre las que no son de confirmación; `null` sin datos. */
export function calcularUptime(comprobaciones: readonly ComprobacionResumida[]): number | null {
  const base = comprobaciones.filter((c) => !c.confirmation);
  if (base.length === 0) return null;
  const buenas = base.filter((c) => c.ok).length;
  return Math.round((buenas / base.length) * 1000) / 10;
}

/** Respuesta media en milisegundos de las comprobaciones correctas; `null` sin datos. */
export function respuestaMedia(comprobaciones: readonly ComprobacionResumida[]): number | null {
  const tiempos = comprobaciones.filter((c) => c.ok && c.responseMs !== null).map((c) => c.responseMs!);
  if (tiempos.length === 0) return null;
  return Math.round(tiempos.reduce((a, b) => a + b, 0) / tiempos.length);
}

const MS_HORA = 3_600_000;
const MS_DIA = 24 * MS_HORA;
const DURACION: Record<RangoUptime, number> = { "24h": MS_DIA, "7d": 7 * MS_DIA, "30d": 30 * MS_DIA, "90d": 90 * MS_DIA };

/** Inicio del rango (UTC) para una fecha de referencia. */
export function inicioDeRango(rango: RangoUptime, ahora: Date): Date {
  if (!RANGOS_UPTIME.includes(rango)) throw new Error("Rango desconocido.");
  return new Date(ahora.getTime() - DURACION[rango]);
}

export interface Cubo {
  /** Inicio del cubo, ISO en UTC. */
  desde: string;
  total: number;
  correctas: number;
  /** Respuesta media de las correctas; `null` si no hubo. */
  respuestaMs: number | null;
}

/** Agrupa las comprobaciones en cubos de una hora (24 h) o de un día (resto), alineados a UTC y en orden. */
export function agruparEnCubos(comprobaciones: readonly ComprobacionResumida[], rango: RangoUptime, ahora: Date): Cubo[] {
  const paso = rango === "24h" ? MS_HORA : MS_DIA;
  const inicio = Math.floor(inicioDeRango(rango, ahora).getTime() / paso) * paso;
  const fin = Math.floor(ahora.getTime() / paso) * paso;
  const cubos = new Map<number, { total: number; correctas: number; tiempos: number[] }>();
  for (let t = inicio; t <= fin; t += paso) cubos.set(t, { total: 0, correctas: 0, tiempos: [] });
  for (const c of comprobaciones) {
    if (c.confirmation) continue;
    const cubo = cubos.get(Math.floor(c.checkedAt.getTime() / paso) * paso);
    if (!cubo) continue;
    cubo.total += 1;
    if (c.ok) {
      cubo.correctas += 1;
      if (c.responseMs !== null) cubo.tiempos.push(c.responseMs);
    }
  }
  return [...cubos.entries()].map(([t, v]) => ({
    desde: new Date(t).toISOString(),
    total: v.total,
    correctas: v.correctas,
    respuestaMs: v.tiempos.length === 0 ? null : Math.round(v.tiempos.reduce((a, b) => a + b, 0) / v.tiempos.length),
  }));
}
