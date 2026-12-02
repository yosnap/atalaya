import { z } from "zod";
import { ALERT_EVENT_STATES, ALERT_RULE_STATES, GOAL_STATES } from "./alert-schema";
import { syncSourceSchema } from "./connection-sources";
import { cursorParamSchema, limitSchema } from "./pagination";
import { dayRangeSchema, isoDay } from "./sync-schema";

/**
 * Esquemas de la API REST y del MCP del módulo de analíticas. Los comparten las rutas y las herramientas:
 * una sola definición de cada entrada.
 */

/**
 * Texto que viene de fuera (GTM, páginas, CRMDev, anotaciones de personas) o dato que el servidor no ha
 * escrito. Toda respuesta lo lleva bajo `datosExternos`, nunca como campo propio ni dentro de una frase.
 */
export interface Externo<T = string> {
  readonly datosExternos: T;
}

export const externo = <T>(valor: T): Externo<T> => ({ datosExternos: valor });

/** Booleano de la query string: solo `true` o `false`. */
const booleanoQuery = z.enum(["true", "false"], { error: "Debe ser true o false" }).transform((valor) => valor === "true");

/** Módulo apagado: las lecturas responden vacío con este aviso y las escrituras se rechazan. */
export const MODULE_OFF_WARNING = "El módulo «analiticas» está apagado para este espacio o esta web: no hay datos que mostrar.";

export const includeArchivedQuerySchema = z.object({ archived: booleanoQuery.optional() });
export const gtmFindingsQuerySchema = z.object({ resolved: booleanoQuery.optional() });

export const alertsQuerySchema = z.object({
  state: z.enum(ALERT_EVENT_STATES).optional(),
  unseen: booleanoQuery.optional(),
  limit: limitSchema,
});
export type AlertsQuery = z.infer<typeof alertsQuerySchema>;

export const annotationsQuerySchema = z
  .object({ archived: booleanoQuery.optional(), from: isoDay.optional(), to: isoDay.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ["from"], message: "«from» no puede ser posterior a «to»" });

/** Marcar eventos como vistos: los indicados o, sin lista, todos los de la web. */
export const alertsSeenBodySchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(100).optional() });

export const goalStateBodySchema = z.strictObject({ state: z.enum(GOAL_STATES) });
export const ruleStateBodySchema = z.strictObject({ state: z.enum(ALERT_RULE_STATES) });
/** Una anotación no se borra ni se reabre: solo se archiva. */
export const annotationStateBodySchema = z.strictObject({ state: z.literal("archivada") });

/** «Comprobar ahora» (`demanda`) y relleno de histórico. El relleno exige rango. */
export const syncRequestBodySchema = z
  .strictObject({
    source: syncSourceSchema,
    kind: z.enum(["demanda", "relleno"], { error: "El tipo debe ser demanda o relleno" }),
    range: dayRangeSchema.optional(),
  })
  .refine((cuerpo) => cuerpo.kind !== "relleno" || cuerpo.range !== undefined, {
    path: ["range"],
    message: "El relleno necesita un rango de días (rangeFrom y rangeTo)",
  });
export type SyncRequestBody = z.infer<typeof syncRequestBodySchema>;

/** Herramienta MCP `metricas`. */
export const metricsToolInputSchema = z
  .strictObject({
    siteId: z.uuid().describe("Identificador de la web"),
    from: isoDay.optional().describe("Primer día, AAAA-MM-DD"),
    to: isoDay.optional().describe("Último día, AAAA-MM-DD"),
    metric: z.string().min(1).max(128).optional(),
    source: z.string().min(1).max(64).optional(),
    limit: z.number().int().min(1).max(100).default(50),
    cursor: cursorParamSchema,
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ["from"], message: "«from» no puede ser posterior a «to»" });
