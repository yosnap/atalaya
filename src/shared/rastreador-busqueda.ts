import { z } from "zod";
import { CLAVES_PAGINAS, ORDENES_PAGINAS, SENTIDOS } from "./rastreador-filtros";

/**
 * Parámetros de la pantalla «Páginas» del rastreador. Todo lo que llegue mal formado cae a su valor por defecto en vez
 * de romper la pantalla, y los paneles abiertos (detalle y consultas) viven en la URL.
 */
export const busquedaRastreadorSchema = z.object({
  filtro: z.enum(CLAVES_PAGINAS as [string, ...string[]]).catch("todas"),
  q: z.string().trim().max(200).catch(""),
  orden: z.enum(ORDENES_PAGINAS).catch("posicion"),
  sentido: z.enum(SENTIDOS).catch("asc"),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
  rastreo: z.uuid().optional().catch(undefined),
  detalle: z.uuid().optional().catch(undefined),
  consultas: z.string().trim().max(2048).optional().catch(undefined),
});
export type BusquedaRastreador = z.infer<typeof busquedaRastreadorSchema>;
