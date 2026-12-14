import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";
import { ORDENES_PAGINAS, SENTIDOS } from "./rastreador-filtros";
import type { EstadoInformeGsc, MetricasGsc } from "./search-console-ui";

export const entradaRastreadorPaginas = z.object({
  siteId: z.uuid(),
  filtro: z.string().max(60).catch(""),
  q: z.string().trim().max(200).catch(""),
  orden: z.enum(ORDENES_PAGINAS).catch("posicion"),
  sentido: z.enum(SENTIDOS).catch("asc"),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
  rastreo: z.uuid().optional().catch(undefined),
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
  /** `null` si el rastreo no trajo el dato. */
  indexable: boolean | null;
  nonIndexableReason: string | null;
}

/** Un rastreo terminado que conserva detalle: lo que ofrece el selector de la cabecera. */
export interface RastreoElegibleUi {
  id: string;
  finishedAt: string | null;
  healthScore: number | null;
}

export interface ResumenRastreadorUi extends SeccionUi {
  /** Rastreos con detalle (los que conserva la poda), del más reciente al más antiguo. */
  rastreos: RastreoElegibleUi[];
  /** Id del rastreo que se está viendo (el pedido si es válido, si no el último). */
  rastreoActivo: string | null;
  /** Se pidió un rastreo por la URL que ya no conserva detalle (o no es de la web): se muestra el último. */
  rastreoNoDisponible: boolean;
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

export const entradaDetallePagina = z.object({ siteId: z.uuid(), paginaId: z.uuid(), rastreo: z.uuid().optional().catch(undefined) });
export const entradaResumenRastreador = z.object({ siteId: z.uuid(), rastreo: z.uuid().optional().catch(undefined) });

export interface DetallePaginaUi extends SeccionUi {
  detalle: {
    pagina: FilaPaginaUi;
    h1Text: string | null;
    h2Count: number;
    resourceType: string | null;
    titleLength: number | null;
    descriptionLength: number | null;
    problemas: string[];
    salientes: { url: string; tipo: string; ambito: string; roto: boolean; statusCode: number | null; anchor: string | null; nofollow: boolean }[];
    entrantes: { origen: string; anchor: string | null; nofollow: boolean }[];
    imagenes: { url: string; alt: string | null; rota: boolean; sizeBytes: number | null }[];
  } | null;
}

export const entradaConsultasDePagina = z.object({ siteId: z.uuid(), url: z.string().trim().min(1).max(2048) });
export const TOPE_CONSULTAS_PAGINA = 100;

export interface ConsultaDePaginaUi extends MetricasGsc {
  consulta: string;
}

export type ConsultasDePaginaUi = SeccionUi & {
  estado: EstadoInformeGsc;
  mensaje: string | null;
  url: string;
  /** La URL pertenece a la propiedad conectada; si no, no se ha pedido nada a Google. */
  enPropiedad: boolean;
  consultas: ConsultaDePaginaUi[];
  hayMas: boolean;
};
