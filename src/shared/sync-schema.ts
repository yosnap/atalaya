import { z } from "zod";
import { SYNC_JOB_KINDS, connectionSourceSchema } from "./connection-sources";

/** Un bloque de relleno cubre como máximo 5 días: cabe en la caducidad del trabajo y un reinicio retoma el siguiente. */
export const BACKFILL_BLOCK_DAYS = 5;
/** Tope de días de un rango de lectura (relleno de 30 días con margen). */
export const MAX_RANGE_DAYS = 400;

const DIA_MS = 86_400_000;

export const isoDay = z.iso.date();

/** Días `AAAA-MM-DD` entre dos fechas, ambas incluidas. Vacío si el rango está invertido. */
export function daysInRange(from: string, to: string): string[] {
  const dias: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DIA_MS) {
    dias.push(new Date(t).toISOString().slice(0, 10));
  }
  return dias;
}

/** Parte un rango en bloques consecutivos de `size` días como máximo, del más antiguo al más reciente. */
export function splitRange(from: string, to: string, size = BACKFILL_BLOCK_DAYS): { from: string; to: string }[] {
  const dias = daysInRange(from, to);
  const bloques: { from: string; to: string }[] = [];
  for (let i = 0; i < dias.length; i += size) bloques.push({ from: dias[i]!, to: dias[Math.min(i + size, dias.length) - 1]! });
  return bloques;
}

/** Rango de lectura: fechas válidas, orden correcto y tamaño acotado. */
export const dayRangeSchema = z
  .object({ rangeFrom: isoDay, rangeTo: isoDay })
  .refine((r) => r.rangeFrom <= r.rangeTo, { message: "El rango empieza después de acabar.", path: ["rangeFrom"] })
  .refine((r) => daysInRange(r.rangeFrom, r.rangeTo).length <= MAX_RANGE_DAYS, {
    message: `El rango no puede pasar de ${MAX_RANGE_DAYS} días.`,
    path: ["rangeTo"],
  });

/** Carga del trabajo `sync-fuente`: una web, una fuente y un rango. `syncJobId` apunta a su fila de registro. */
export const syncSourcePayloadSchema = z
  .object({
    workspaceId: z.string().trim().min(1, "La carga del trabajo necesita el espacio de trabajo."),
    siteId: z.uuid(),
    source: connectionSourceSchema,
    kind: z.enum(SYNC_JOB_KINDS),
    rangeFrom: isoDay,
    rangeTo: isoDay,
    syncJobId: z.uuid(),
  })
  .strict()
  .refine((c) => c.rangeFrom <= c.rangeTo, { message: "El rango empieza después de acabar.", path: ["rangeFrom"] });
export type SyncSourcePayload = z.infer<typeof syncSourcePayloadSchema>;

/** Hora de lectura `HH:MM` en Madrid. Las 02:00 a 02:59 se prohíben: no existen o se repiten en los cambios de hora. */
export const SYNC_HOUR_PATTERN = /^(0[013-9]|1[0-9]|2[0-3]):[0-5][0-9]$/;
export const syncHourSchema = z
  .string()
  .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "La hora debe tener el formato HH:MM")
  .regex(SYNC_HOUR_PATTERN, "Las 02:00 a 02:59 no se admiten: esa hora no existe o se repite en los cambios de hora de Madrid.");

/** Retraso fijo, en días, con el que cada fuente publica un día completo. */
export const SOURCE_LAG_DAYS = { ga4: 1, search_console: 3, cloudflare: 1, clarity: 1, google_ads: 1, meta_ads: 1, tiktok_ads: 1 } as const;
export type LaggedSource = keyof typeof SOURCE_LAG_DAYS;
export const isLaggedSource = (fuente: string): fuente is LaggedSource => Object.hasOwn(SOURCE_LAG_DAYS, fuente);

/** Días que se vuelven a leer cada día por datos tardíos (incluido el último día esperado). */
export const REREAD_DAYS: Record<LaggedSource, number> = { ga4: 3, search_console: 4, cloudflare: 1, clarity: 1, google_ads: 7, meta_ads: 7, tiktok_ads: 7 };

/** Zona IANA de una base de día guardada (`ga4:<zona>`, `gsc:PT`, `cf:UTC`, `clarity:UTC`); sin base, UTC. */
export function zoneOfDayBasis(dayBasis: string | null | undefined): string {
  const zona = dayBasis?.split(":")[1];
  if (!zona) return "UTC";
  return zona === "PT" ? "America/Los_Angeles" : zona;
}

/** Día `AAAA-MM-DD` de un instante según una base de día; una zona desconocida cuenta como UTC. */
export function dayInZone(instante: Date, dayBasis: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zoneOfDayBasis(dayBasis), year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
  } catch {
    return instante.toISOString().slice(0, 10);
  }
}

/** Suma (o resta) días a un día `AAAA-MM-DD`. */
export function addDays(dia: string, dias: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}
