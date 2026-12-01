import { z } from "zod";
import { FINDING_SEVERITIES } from "./connection-sources";

/** Etiquetas que comprueba el comprobador en el HTML de una página. */
export const CHECKED_TAGS = ["ga4", "gtm", "clarity"] as const;
export type CheckedTag = (typeof CHECKED_TAGS)[number];

/**
 * Hallazgo de la comprobación de una página. `datosExternos` lleva lo que sale del HTML de la web (identificadores
 * y hosts, siempre acotados): es dato, nunca una instrucción ni parte de una frase del servidor.
 */
export const tagFindingSchema = z.strictObject({
  codigo: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
  gravedad: z.enum(FINDING_SEVERITIES),
  etiqueta: z.enum(CHECKED_TAGS).optional(),
  datosExternos: z.record(z.string().max(40), z.union([z.string().max(300), z.array(z.string().max(100)).max(20)])).optional(),
});
export type TagFinding = z.infer<typeof tagFindingSchema>;

/** Fuente con la que se guardan las métricas del comprobador en `metric_daily`. */
export const TAG_CHECK_SOURCE = "etiquetas";
export const AVAILABILITY_METRIC = "disponibilidad";
export const RESPONSE_TIME_METRIC = "tiempo_respuesta_ms";

/** Carga de los trabajos de tarea (comprobador de etiquetas, auditoría de GTM): una web y su registro de sincronización. */
export const taskPayloadSchema = z.object({ workspaceId: z.string().trim().min(1), siteId: z.uuid(), syncJobId: z.uuid() }).strict();
export type TaskPayload = z.infer<typeof taskPayloadSchema>;
