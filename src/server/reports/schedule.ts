import type { ReportSchedule } from "../../shared/report-schema";
import { madridInstant, SCHEDULE_TIMEZONE } from "../sync/schedule";

const formatoDia = new Intl.DateTimeFormat("en-CA", { timeZone: SCHEDULE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Día (AAAA-MM-DD) que marca el reloj de Madrid en un instante. */
export function madridDay(instante: Date): string {
  return formatoDia.format(instante);
}

/** Suma días a una fecha AAAA-MM-DD sin pasar por zonas horarias. */
export function addDays(dia: string, dias: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana ISO (1 lunes a 7 domingo) de una fecha AAAA-MM-DD. */
export function isoWeekday(dia: string): number {
  return new Date(`${dia}T00:00:00Z`).getUTCDay() || 7;
}

function addMonths(dia: string, meses: number): { anio: number; mes: number } {
  const [anio, mes] = dia.split("-").map(Number) as [number, number];
  const indice = anio * 12 + (mes - 1) + meses;
  return { anio: Math.floor(indice / 12), mes: (indice % 12) + 1 };
}

const dosCifras = (n: number) => String(n).padStart(2, "0");

/**
 * Primer envío estrictamente posterior a `despues` según la programación, en hora de Madrid y como instante UTC.
 * Las horas válidas excluyen 02:00 a 02:59, así que cada instante existe una sola vez aunque cambie la hora.
 * El día del mes llega como máximo a 28: existe en todos los meses.
 */
export function computeNextSendAt(programacion: ReportSchedule, despues: Date): Date | null {
  if (programacion.tipo === "ninguna") return null;
  const hoy = madridDay(despues);
  const candidato = (dia: string) => madridInstant(dia, programacion.hora);
  const posterior = (dias: string[]) => dias.map(candidato).find((i) => i.getTime() > despues.getTime()) ?? null;

  if (programacion.tipo === "semanal") {
    const dias = Array.from({ length: 8 }, (_, i) => addDays(hoy, i)).filter((d) => isoWeekday(d) === programacion.diaSemana);
    return posterior(dias);
  }
  if (programacion.tipo === "mensual") {
    const dias = [0, 1].map((m) => {
      const { anio, mes } = addMonths(hoy, m);
      return `${anio}-${dosCifras(mes)}-${dosCifras(programacion.diaMes)}`;
    });
    return posterior(dias);
  }
  // Personalizada: desde + k * cadaDias; salta los periodos ya vencidos.
  const primera = candidato(programacion.desde);
  if (primera.getTime() > despues.getTime()) return primera;
  const dias = Math.floor((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${programacion.desde}T00:00:00Z`)) / 86_400_000);
  const k = Math.floor(dias / programacion.cadaDias);
  return posterior([0, 1, 2].map((s) => addDays(programacion.desde, (k + s) * programacion.cadaDias)));
}
