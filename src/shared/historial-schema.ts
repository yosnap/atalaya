import { z } from "zod";

/** Estados filtrables del historial de seguimiento (las lecturas de fuente no se filtran por este). */
export const ESTADOS_HISTORIAL = ["todas", "abiertas", "resueltas"] as const;
export type EstadoHistorial = (typeof ESTADOS_HISTORIAL)[number];

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Búsqueda del historial en la URL; los valores raros se descartan sin error (2.14). */
export const busquedaHistorialSchema = z.object({
  estado: z.enum(ESTADOS_HISTORIAL).optional().catch(undefined),
  desde: z.string().regex(FECHA, "Usa el formato AAAA-MM-DD").optional().catch(undefined),
  hasta: z.string().regex(FECHA, "Usa el formato AAAA-MM-DD").optional().catch(undefined),
});
export type BusquedaHistorial = z.output<typeof busquedaHistorialSchema>;