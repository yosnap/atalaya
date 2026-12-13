import { z } from "zod";
import { featureSchema, SEO_FEATURES } from "./seo";

/** Una función de pago de una web: su coste estimado, su fórmula y lo gastado de verdad este mes. */
export const filaConsumoSchema = z.object({
  feature: featureSchema,
  encendida: z.boolean(),
  /** Coste mensual estimado con la configuración actual (0 en las funciones a demanda). */
  mensualUsd: z.number().nonnegative(),
  /** Coste de una operación suelta (una auditoría, una búsqueda, un lote); nulo si la función es periódica. */
  porOperacionUsd: z.number().nonnegative().nullable(),
  /** Cuenta legible, p. ej. «12 palabras x 30 días x 0,0048 USD». */
  formula: z.string(),
  detalle: z.string(),
  /** Gasto confirmado este mes en esta web y función. */
  gastoRealUsd: z.number().nonnegative(),
  /** Importe reservado y aún sin confirmar. */
  reservadoUsd: z.number().nonnegative(),
});
export type FilaConsumoUi = z.infer<typeof filaConsumoSchema>;

export const consumoSchema = z.object({
  moduloActivo: z.boolean(),
  mes: z.string(),
  filas: z.array(filaConsumoSchema),
  /** Gasto del mes que no se atribuye a ninguna función (p. ej. LLM). */
  otros: z.object({ gastoRealUsd: z.number().nonnegative(), reservadoUsd: z.number().nonnegative() }),
  /** Estimación mensual de lo que está encendido en esta web. */
  totalEstimadoMensualUsd: z.number().nonnegative(),
  topeUsd: z.number().nonnegative(),
  /** Comprometido del mes en todo el espacio (todas las webs). */
  comprometidoEspacioUsd: z.number().nonnegative(),
  usdEurRate: z.number().positive(),
});
export type ConsumoUi = z.infer<typeof consumoSchema>;

export const entradaConsumoSchema = z.object({ siteId: z.string().uuid() });
export const entradaValorarEncendidoSchema = z.object({ siteId: z.string().uuid(), feature: featureSchema });

export const valoracionEncendidoSchema = z.object({
  feature: featureSchema,
  estimacionMensualUsd: z.number().nonnegative(),
  porOperacionUsd: z.number().nonnegative().nullable(),
  /** Comprometido del mes más lo que falta por gastar de todo lo encendido del espacio, con esta función incluida. */
  proyectadoUsd: z.number().nonnegative(),
  topeUsd: z.number().nonnegative(),
  superaTope: z.boolean(),
});
export type ValoracionEncendidoUi = z.infer<typeof valoracionEncendidoSchema>;

export const FUNCIONES_CON_CONSUMO = SEO_FEATURES;

export const entradaCambiarFuncionSchema = z.object({ siteId: z.string().uuid(), feature: featureSchema, enabled: z.boolean(), confirmarSuperaTope: z.boolean().default(false) });
export type EntradaCambiarFuncion = z.input<typeof entradaCambiarFuncionSchema>;

export const resultadoCambioSchema = z.object({ feature: featureSchema, enabled: z.boolean(), previo: z.boolean() });
export type ResultadoCambioUi = z.infer<typeof resultadoCambioSchema>;
