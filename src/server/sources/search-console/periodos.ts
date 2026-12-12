import { addDays, dayInZone } from "../../../shared/sync-schema";
import type { GscGranularidad, GscRango } from "../../../shared/search-console-ui";
import { GSC_DELAY_DAYS, GSC_TIME_ZONE } from "./queries";

/** Meses de histórico que conserva Search Console. */
export const GSC_RETENCION_MESES = 16;

const DIAS: Record<Exclude<GscRango, "16m">, number> = { "7d": 7, "28d": 28, "3m": 91, "6m": 182, "12m": 364 };

export interface PeriodosGsc {
  actual: { from: string; to: string; recortado: boolean };
  /** Mismo largo inmediatamente antes; nulo si empieza antes de lo que Google conserva. */
  anterior: { from: string; to: string } | null;
  granularidad: GscGranularidad;
}

/** Último día cerrado de Search Console: hoy en Los Ángeles menos el retraso fijo. */
export function ultimoDiaGsc(ahora: Date): string {
  return addDays(dayInZone(ahora, `gsc:${GSC_TIME_ZONE}`), -GSC_DELAY_DAYS);
}

/** Primer día que Search Console aún conserva (16 meses naturales hacia atrás desde el día de hoy en su zona). */
export function primerDiaConservado(ahora: Date): string {
  const hoy = dayInZone(ahora, `gsc:${GSC_TIME_ZONE}`);
  const [y, m, d] = hoy.split("-").map(Number) as [number, number, number];
  const fecha = new Date(Date.UTC(y, m - 1 - GSC_RETENCION_MESES, d));
  // Si el mes de destino es más corto, JS desborda al mes siguiente: se corrige al último día del mes.
  if (fecha.getUTCDate() !== d) fecha.setUTCDate(0);
  return addDays(fecha.toISOString().slice(0, 10), 1);
}

export function diasEntre(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Periodos del informe para un rango: el actual (acabado en el último día cerrado) y el anterior equivalente. */
export function calcularPeriodos(rango: GscRango, ahora: Date, granularidad?: GscGranularidad): PeriodosGsc {
  const to = ultimoDiaGsc(ahora);
  const minimo = primerDiaConservado(ahora);
  const nominal = rango === "16m" ? minimo : addDays(to, -(DIAS[rango] - 1));
  const recortado = nominal < minimo;
  const from = recortado ? minimo : nominal;
  const largo = diasEntre(from, to);
  const previoTo = addDays(from, -1);
  const previoFrom = addDays(previoTo, -(largo - 1));
  const anterior = previoFrom >= minimo ? { from: previoFrom, to: previoTo } : null;
  const porDefecto: GscGranularidad = largo > 91 ? "semanal" : "diaria";
  return { actual: { from, to, recortado }, anterior, granularidad: granularidad ?? porDefecto };
}

/** Inicio del tramo semanal (siete días contados desde el inicio del periodo) al que pertenece una fecha. */
export function inicioDeTramo(fecha: string, desde: string): string {
  const salto = Math.floor((diasEntre(desde, fecha) - 1) / 7) * 7;
  return addDays(desde, salto);
}
