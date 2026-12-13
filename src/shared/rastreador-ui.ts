import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";
import { ORDENES_PAGINAS, SENTIDOS } from "./rastreador-filtros";

export const entradaRastreadorPaginas = z.object({
  siteId: z.uuid(),
  filtro: z.string().max(60).catch(""),
  q: z.string().trim().max(200).catch(""),
  orden: z.enum(ORDENES_PAGINAS).catch("posicion"),
  sentido: z.enum(SENTIDOS).catch("asc"),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type EntradaRastreadorPaginas = z.infer<typeof entradaRastreadorPaginas>;

export interface FilaPaginaUi {
  id: string;
  url: string;
  finalUrl: string | null;
  statusCode: number | null;
  responseMs: number | null;
  words: number | null;
  clickDepth: number | null;
  title: string | null;
  description: string | null;
  h1Count: number;
  inboundLinks: number;
  internalLinksOut: number;
  externalLinksOut: number;
  canonicalState: string;
  canonicalUrl: string | null;
  sizeBytes: number | null;
}

export interface ResumenRastreadorUi extends SeccionUi {
  tieneDetalle: boolean;
  finishedAt: string | null;
  detalleIncompleto: boolean;
  linksTruncados: boolean;
  imagenesTruncadas: boolean;
  aparicionesTruncadas: boolean;
  recuentos: { paginas: Record<string, number>; enlaces: Record<string, number>; imagenes: Record<string, number> };
}

export interface ListaPaginasUi extends SeccionUi {
  filtro: string;
  total: number;
  pagina: number;
  tamano: number;
  filas: FilaPaginaUi[];
}
