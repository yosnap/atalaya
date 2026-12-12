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
    if (c.confirmation) {
      // Una confirmación correcta corta la racha: el fallo no se sostuvo.
      if (c.ok) break;
      continue;
    }
    if (c.ok) break;
    seguidos += 1;
  }
  return seguidos >= UPTIME_FALLOS_PARA_INCIDENTE ? "confirmar" : "nada";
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

/** Paso de los cubos: por hora en 24 h y 7 d, por día en 30 d y 90 d. */
export const pasoDeRango = (rango: RangoUptime): "hour" | "day" => (rango === "24h" || rango === "7d" ? "hour" : "day");

/** Agregado de una hora o un día (UTC) calculado en SQL; ver `aggregateChecks`. */
export interface BucketAgregado {
  bucket: Date;
  total: number;
  correctas: number;
  /** Suma y número de tiempos de respuesta de las correctas. */
  sumaMs: number;
  conMs: number;
}

/** Cubos en orden y sin huecos a partir de los agregados de SQL. */
export function cubosDeAgregados(agregados: readonly BucketAgregado[], rango: RangoUptime, ahora: Date): Cubo[] {
  const paso = pasoDeRango(rango) === "hour" ? MS_HORA : MS_DIA;
  const inicio = Math.floor(inicioDeRango(rango, ahora).getTime() / paso) * paso;
  const fin = Math.floor(ahora.getTime() / paso) * paso;
  const porInicio = new Map(agregados.map((a) => [a.bucket.getTime(), a]));
  const cubos: Cubo[] = [];
  for (let t = inicio; t <= fin; t += paso) {
    const a = porInicio.get(t);
    cubos.push({ desde: new Date(t).toISOString(), total: a?.total ?? 0, correctas: a?.correctas ?? 0, respuestaMs: a && a.conMs > 0 ? Math.round(a.sumaMs / a.conMs) : null });
  }
  return cubos;
}

/** Uptime (un decimal) y respuesta media del conjunto de agregados; `null` sin datos. */
export function resumenDeAgregados(agregados: readonly BucketAgregado[]): { uptime: number | null; respuestaMs: number | null } {
  const total = agregados.reduce((a, b) => a + b.total, 0);
  const correctas = agregados.reduce((a, b) => a + b.correctas, 0);
  const conMs = agregados.reduce((a, b) => a + b.conMs, 0);
  const sumaMs = agregados.reduce((a, b) => a + b.sumaMs, 0);
  return { uptime: total === 0 ? null : Math.round((correctas / total) * 1000) / 10, respuestaMs: conMs === 0 ? null : Math.round(sumaMs / conMs) };
}

export type EstadoUptime = "operativa" | "operativa_con_fallos" | "caida" | "sin_datos";

/** Estado visible: sin incidente abierto pero con la última comprobación fallida, no se dice «operativa» a secas. */
export function estadoDeUptime(hayIncidenteAbierto: boolean, ultima: { ok: boolean } | null): EstadoUptime {
  if (hayIncidenteAbierto) return "caida";
  if (!ultima) return "sin_datos";
  return ultima.ok ? "operativa" : "operativa_con_fallos";
}
