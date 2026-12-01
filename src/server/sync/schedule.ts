import type { PgBoss } from "pg-boss";
import type { Logger } from "pino";
import { REREAD_DAYS, SOURCE_LAG_DAYS, addDays, dayInZone, isLaggedSource } from "../../shared/sync-schema";
import { claimRescheduleRequests, listWorkspaceSchedules, type Database } from "../db";
import { QUEUE_NAMES } from "../worker/queues";

export const SCHEDULE_TIMEZONE = "Europe/Madrid";
/** Separación entre fuentes de una misma lectura diaria, para no lanzarlas todas a la vez. */
export const SOURCE_STAGGER_SECONDS = 180;

export const scheduleKey = (workspaceId: string) => `lectura-diaria-${workspaceId}`;

/** Cron diario de una hora `HH:MM` (interpretada en `Europe/Madrid` por pg-boss). */
export function cronOfHour(hora: string): string {
  const [h, m] = hora.split(":").map(Number);
  return `${m} ${h} * * *`;
}

export interface DailyReadPlan {
  source: string;
  kind: "diaria" | "foto";
  rangeFrom: string;
  rangeTo: string;
}

/**
 * Rango de la lectura diaria de una fuente: termina en el último día esperado (base de día de la fuente
 * menos su retraso) y empieza lo necesario para releer los datos tardíos (3 días GA4, 4 Search Console).
 * La foto de Clarity es de un solo día.
 */
export function planDailyRead(source: string, dayBasis: string | null, now: Date): DailyReadPlan | undefined {
  if (!isLaggedSource(source)) return undefined;
  const hasta = addDays(dayInZone(now, dayBasis), -SOURCE_LAG_DAYS[source]);
  return { source, kind: source === "clarity" ? "foto" : "diaria", rangeFrom: addDays(hasta, -(REREAD_DAYS[source] - 1)), rangeTo: hasta };
}

type ScheduleClient = Pick<PgBoss, "schedule" | "unschedule" | "getSchedules">;

export interface DesiredSchedule {
  workspaceId: string;
  syncHourMadrid: string;
}

/**
 * Deja los horarios de pg-boss iguales a los deseados, sin duplicar: uno por espacio, identificado por su
 * `key`. Si cambia la hora se retira el horario anterior y se crea el nuevo; si el espacio ya no tiene webs
 * se retira. Devuelve cuántos horarios creó, cambió y retiró.
 */
export async function reconcileSchedules(boss: ScheduleClient, deseados: DesiredSchedule[]): Promise<{ creados: number; cambiados: number; retirados: number }> {
  const existentes = (await boss.getSchedules()).filter((h) => h.name === QUEUE_NAMES.lecturaDiaria);
  const porClave = new Map(existentes.map((h) => [h.key, h]));
  const resultado = { creados: 0, cambiados: 0, retirados: 0 };
  const claves = new Set<string>();
  for (const d of deseados) {
    const key = scheduleKey(d.workspaceId);
    claves.add(key);
    const cron = cronOfHour(d.syncHourMadrid);
    const actual = porClave.get(key);
    if (actual && actual.cron === cron && actual.timezone === SCHEDULE_TIMEZONE) continue;
    if (actual) {
      await boss.unschedule(QUEUE_NAMES.lecturaDiaria, key);
      resultado.cambiados += 1;
    } else {
      resultado.creados += 1;
    }
    await boss.schedule(QUEUE_NAMES.lecturaDiaria, cron, { workspaceId: d.workspaceId }, { tz: SCHEDULE_TIMEZONE, key });
  }
  for (const h of existentes) {
    if (claves.has(h.key)) continue;
    await boss.unschedule(QUEUE_NAMES.lecturaDiaria, h.key);
    resultado.retirados += 1;
  }
  return resultado;
}

/**
 * Atiende las solicitudes `reprogramar` y reconcilia los horarios con los ajustes de los espacios. La web
 * guarda la hora en `workspace_setting` y pide la reprogramación insertando en `sync_request`; al reconciliar
 * cada minuto, una hora cambiada se aplica aunque la solicitud se pierda.
 */
export async function syncSchedules(boss: ScheduleClient, db: Database, logger: Logger): Promise<void> {
  try {
    const solicitudes = await claimRescheduleRequests(db);
    const resultado = await reconcileSchedules(boss, await listWorkspaceSchedules(db));
    if (solicitudes > 0 || resultado.creados + resultado.cambiados + resultado.retirados > 0) {
      logger.info({ evento: "sync.programacion", solicitudes, ...resultado }, "Programación de lecturas diarias actualizada");
    }
  } catch (error) {
    logger.error({ evento: "sync.programacion_fallida", err: error }, "No se pudo actualizar la programación de lecturas diarias");
  }
}

/** Instante UTC en que el reloj de Madrid marca `hora` (`HH:MM`) el día `dia`. Solo para horas que existen una vez. */
export function madridInstant(dia: string, hora: string): Date {
  const aproximado = Date.parse(`${dia}T${hora}:00Z`);
  const desfase = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: SCHEDULE_TIMEZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(new Date(t))
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - Math.floor(t / 1000) * 1000;
  };
  const primero = aproximado - desfase(aproximado);
  return new Date(aproximado - desfase(primero));
}
