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
