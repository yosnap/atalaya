import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";
import { CLAVES_ENLACES, CLAVES_IMAGENES, ORDENES_ENLACES, ORDENES_IMAGENES, SENTIDOS } from "./rastreador-filtros";

/** Tipos de destino que lista el rastreador además de las páginas. */
export const TIPOS_DESTINO = ["enlaces", "imagenes"] as const;
export type TipoDestino = (typeof TIPOS_DESTINO)[number];

const base = {
  q: z.string().trim().max(200).catch(""),
  sentido: z.enum(SENTIDOS).catch("asc"),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
  rastreo: z.uuid().optional().catch(undefined),
};

/** Parámetros de las pantallas Enlaces e Imágenes: lo mal formado cae a su valor por defecto y el panel abierto vive en la URL. */
export const busquedaEnlacesSchema = z.object({
  filtro: z.enum(CLAVES_ENLACES as [string, ...string[]]).catch("todos"),
  orden: z.enum(ORDENES_ENLACES).catch("url"),
  origen: z.uuid().optional().catch(undefined),
  ...base,
});
export const busquedaImagenesSchema = z.object({
  filtro: z.enum(CLAVES_IMAGENES as [string, ...string[]]).catch("todas"),
  orden: z.enum(ORDENES_IMAGENES).catch("url"),
  origen: z.uuid().optional().catch(undefined),
  ...base,
});
export type BusquedaDestinos = z.infer<typeof busquedaEnlacesSchema> | z.infer<typeof busquedaImagenesSchema>;

const lista = { siteId: z.uuid(), filtro: z.string().max(60).catch(""), q: base.q, sentido: base.sentido, pagina: base.pagina, rastreo: base.rastreo };
export const entradaRastreadorEnlaces = z.object({ ...lista, orden: z.enum(ORDENES_ENLACES).catch("url") });
export const entradaRastreadorImagenes = z.object({ ...lista, orden: z.enum(ORDENES_IMAGENES).catch("url") });
export const entradaOrigenesDestino = z.object({ siteId: z.uuid(), tipo: z.enum(TIPOS_DESTINO), destinoId: z.uuid(), rastreo: base.rastreo });

export interface FilaEnlaceUi {
  id: string;
  url: string;
  tipo: string;
  ambito: string;
  esquema: string;
  usos: number;
  usosNofollow: number;
  usosAnclaVacia: number;
  roto: boolean;
  statusCode: number | null;
}

export interface FilaImagenUi {
  id: string;
  url: string;
  ambito: string;
  formato: string | null;
  usos: number;
  usosSinAlt: number;
  sizeBytes: number | null;
  roto: boolean;
  statusCode: number | null;
  width: number | null;
  height: number | null;
}

interface ListaDestinosUi extends SeccionUi {
  filtro: string;
  total: number;
  /** Suma de apariciones de los destinos listados (un destino puede aparecer muchas veces). */
  apariciones: number;
  pagina: number;
  tamano: number;
}
export type ListaEnlacesUi = ListaDestinosUi & { filas: FilaEnlaceUi[] };
export type ListaImagenesUi = ListaDestinosUi & { filas: FilaImagenUi[] };

export interface OrigenDestinoUi {
  pageUrl: string;
  /** Texto ancla del enlace o alt de la imagen en esa aparición: dato no confiable. */
  texto: string | null;
  nofollow: boolean;
}

export interface OrigenesDestinoUi extends SeccionUi {
  destino: { url: string; usos: number } | null;
  /** Apariciones del destino en total; las listadas son como máximo `TOPE_ORIGENES`. */
  total: number;
  origenes: OrigenDestinoUi[];
}
