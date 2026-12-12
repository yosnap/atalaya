import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";

/**
 * Contrato del informe de Search Console del panel: estado de vista en la URL (en español), tipos de la respuesta y
 * umbrales de color. Se comparte entre servidor y cliente; no importa nada de servidor.
 */

export const GSC_RANGOS = ["7d", "28d", "3m", "6m", "12m", "16m"] as const;
export type GscRango = (typeof GSC_RANGOS)[number];
export const GSC_RANGO_DEFECTO: GscRango = "28d";
export const GSC_RANGO_ETIQUETA: Record<GscRango, string> = { "7d": "7 días", "28d": "28 días", "3m": "3 meses", "6m": "6 meses", "12m": "12 meses", "16m": "16 meses" };

export const GSC_PESTANAS = ["consultas", "paginas", "paises", "dispositivos", "apariencia", "fechas"] as const;
export type GscPestana = (typeof GSC_PESTANAS)[number];
export const GSC_PESTANA_ETIQUETA: Record<GscPestana, string> = { consultas: "Consultas", paginas: "Páginas", paises: "Países", dispositivos: "Dispositivos", apariencia: "Apariencia", fechas: "Fechas" };

/**
 * Tipo de búsqueda. Discover y Google News se dejan fuera: Google no admite la dimensión `query` en ellos, que es la
 * base de la pestaña de consultas y de «Cambios en búsquedas».
 */
export const GSC_TIPOS_BUSQUEDA = ["web", "imagen", "video", "noticias"] as const;
export type GscTipoBusqueda = (typeof GSC_TIPOS_BUSQUEDA)[number];
export const GSC_TIPO_BUSQUEDA_DEFECTO: GscTipoBusqueda = "web";
export const GSC_TIPO_BUSQUEDA_ETIQUETA: Record<GscTipoBusqueda, string> = { web: "Web", imagen: "Imagen", video: "Vídeo", noticias: "Noticias" };
/** Valor de `type` en la API de Search Console. */
export const GSC_TIPO_BUSQUEDA_API: Record<GscTipoBusqueda, "web" | "image" | "video" | "news"> = { web: "web", imagen: "image", video: "video", noticias: "news" };

export const GSC_GRANULARIDADES = ["diaria", "semanal"] as const;
export type GscGranularidad = (typeof GSC_GRANULARIDADES)[number];

export const GSC_SERIES = ["clics", "impresiones", "ctr", "posicion"] as const;
export type GscSerie = (typeof GSC_SERIES)[number];
export const GSC_SERIES_DEFECTO: readonly GscSerie[] = ["clics", "impresiones"];

export const GSC_FILTRO_DIMENSIONES = ["consulta", "pagina", "pais", "dispositivo"] as const;
export type GscFiltroDimension = (typeof GSC_FILTRO_DIMENSIONES)[number];
export const GSC_FILTRO_DIMENSION_ETIQUETA: Record<GscFiltroDimension, string> = { consulta: "Consulta", pagina: "Página", pais: "País", dispositivo: "Dispositivo" };
export const GSC_OPERADORES = ["contiene", "igual", "no-contiene"] as const;
export type GscOperador = (typeof GSC_OPERADORES)[number];
export const GSC_OPERADOR_ETIQUETA: Record<GscOperador, string> = { contiene: "contiene", igual: "es igual a", "no-contiene": "no contiene" };
export const GSC_FILTROS_MAX = 4;

export const GSC_ORDENES = ["clics", "impresiones", "ctr", "posicion", "visibilidad", "nombre"] as const;
export type GscOrden = (typeof GSC_ORDENES)[number];

export const GSC_CAMBIOS = ["nuevas", "entraron-top10", "salieron-top10", "mejoradas", "empeoradas", "cerca-top10"] as const;
export type GscCambio = (typeof GSC_CAMBIOS)[number];
export const GSC_CAMBIO_ETIQUETA: Record<GscCambio, string> = {
  nuevas: "Consultas nuevas",
  "entraron-top10": "Entraron al top 10",
  "salieron-top10": "Salieron del top 10",
  mejoradas: "Mejoradas",
  empeoradas: "Empeoradas",
  "cerca-top10": "Cerca del top 10",
};

export interface GscFiltro {
  dimension: GscFiltroDimension;
  operador: GscOperador;
  valor: string;
}

/** Un filtro en la URL: `dimension:operador:valor` con el valor codificado; varios, separados por coma. */
export function serializarFiltros(filtros: readonly GscFiltro[]): string {
  return filtros.map((f) => `${f.dimension}:${f.operador}:${encodeURIComponent(f.valor)}`).join(",");
}

export function parsearFiltros(texto: string | undefined): GscFiltro[] {
  if (!texto) return [];
  const filtros: GscFiltro[] = [];
  for (const trozo of texto.split(",")) {
    const [dimension, operador, ...resto] = trozo.split(":");
    if (!GSC_FILTRO_DIMENSIONES.includes(dimension as GscFiltroDimension) || !GSC_OPERADORES.includes(operador as GscOperador)) continue;
    let valor: string;
    try {
      valor = decodeURIComponent(resto.join(":"));
    } catch {
      continue;
    }
    if (valor.length === 0 || valor.length > 200) continue;
    filtros.push({ dimension: dimension as GscFiltroDimension, operador: operador as GscOperador, valor });
    if (filtros.length >= GSC_FILTROS_MAX) break;
  }
  return filtros;
}

const listaSeries = z
  .string()
  .max(60)
  .transform((t) => [...new Set(t.split(",").filter((s): s is GscSerie => GSC_SERIES.includes(s as GscSerie)))]);

/** Estado de vista en la URL: lo inválido cae al valor por defecto sin error. */
export const busquedaSearchConsoleSchema = z.object({
  rango: z.enum(GSC_RANGOS).optional().catch(undefined),
  pestana: z.enum(GSC_PESTANAS).optional().catch(undefined),
  granularidad: z.enum(GSC_GRANULARIDADES).optional().catch(undefined),
  series: z.string().max(60).optional().catch(undefined),
  filtro: z.string().max(900).optional().catch(undefined),
  orden: z.enum(GSC_ORDENES).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(1000).optional().catch(undefined),
  cambio: z.enum(GSC_CAMBIOS).optional().catch(undefined),
  "tipo-busqueda": z.enum(GSC_TIPOS_BUSQUEDA).optional().catch(undefined),
  /** Consulta cuyo panel de páginas está abierto. */
  "consulta-paginas": z.string().min(1).max(200).optional().catch(undefined),
});
export type BusquedaSearchConsole = z.infer<typeof busquedaSearchConsoleSchema>;

/** Series visibles según la URL (por defecto clics e impresiones; al menos una). */
export function seriesDeUrl(texto: string | undefined): GscSerie[] {
  const series = listaSeries.safeParse(texto ?? "");
  return series.success && series.data.length > 0 ? series.data : [...GSC_SERIES_DEFECTO];
}

/** Entrada del informe tal y como llega al servidor, con los defectos ya aplicados. */
export const entradaInformeSearchConsole = z.object({
  siteId: z.uuid(),
  rango: z.enum(GSC_RANGOS).catch(GSC_RANGO_DEFECTO),
  pestana: z.enum(GSC_PESTANAS).catch("consultas"),
  granularidad: z.enum(GSC_GRANULARIDADES).optional().catch(undefined),
  filtro: z.string().max(900).catch(""),
  orden: z.enum(GSC_ORDENES).catch("clics"),
  pagina: z.coerce.number().int().min(1).max(1000).catch(1),
  tipoBusqueda: z.enum(GSC_TIPOS_BUSQUEDA).catch(GSC_TIPO_BUSQUEDA_DEFECTO),
});
/** Mismo esquema sin tolerancia: solo sirve para detectar y registrar los valores que el tolerante sustituye por los de defecto. */
export const entradaInformeSearchConsoleEstricta = z.object({
  siteId: z.uuid(),
  rango: z.enum(GSC_RANGOS).optional(),
  pestana: z.enum(GSC_PESTANAS).optional(),
  granularidad: z.enum(GSC_GRANULARIDADES).optional(),
  filtro: z.string().max(900).optional(),
  orden: z.enum(GSC_ORDENES).optional(),
  pagina: z.coerce.number().int().min(1).max(1000).optional(),
  tipoBusqueda: z.enum(GSC_TIPOS_BUSQUEDA).optional(),
});
export type EntradaInformeSearchConsole = z.infer<typeof entradaInformeSearchConsole>;

/** Una consulta para enriquecer: una línea, sin saltos ni caracteres de control (la base de datos los rechaza). */
const consultaEnriquecible = z
  .string()
  .min(1, "La consulta no puede estar vacía.")
  .max(200, "Una consulta no puede pasar de 200 caracteres.")
  .regex(/^[^\p{Cc}]+$/u, "Las consultas no pueden llevar saltos de línea ni caracteres de control.");
export const entradaCambiosBusquedas = z.object({ siteId: z.uuid(), tipoBusqueda: z.enum(GSC_TIPOS_BUSQUEDA).catch(GSC_TIPO_BUSQUEDA_DEFECTO) });

/** Páginas que posicionan una consulta: rango y tipo del informe que se está viendo. */
export const entradaPaginasDeConsulta = z.object({
  siteId: z.uuid(),
  rango: z.enum(GSC_RANGOS).catch(GSC_RANGO_DEFECTO),
  tipoBusqueda: z.enum(GSC_TIPOS_BUSQUEDA).catch(GSC_TIPO_BUSQUEDA_DEFECTO),
  consulta: consultaEnriquecible,
});
export const entradaEnriquecerConsultas = z.object({
  siteId: z.uuid(),
  /** Rango del informe que se está viendo: el servidor comprueba las consultas contra lo que esa lectura contiene. */
  rango: z.enum(GSC_RANGOS).catch(GSC_RANGO_DEFECTO),
  consultas: z.array(consultaEnriquecible).min(1).max(100),
});

export const GSC_FILAS_POR_PAGINA = 25;

/** Métricas de una fila o del total. `ctr` va en 0..1 y `posicion` es la media ponderada por impresiones. */
export interface MetricasGsc {
  clics: number;
  impresiones: number;
  ctr: number;
  posicion: number;
}

export interface EnriquecimientoGsc {
  volumen: number | null;
  cpc: number | null;
  dificultad: number | null;
  competencia: number | null;
  intencion: string | null;
}

export interface FilaInformeGsc extends MetricasGsc {
  clave: string;
  /** Impresiones por CTR esperado de su posición: clics que cabría esperar. */
  visibilidad: number;
  enriquecimiento: EnriquecimientoGsc | null;
  /** Solo en la pestaña de consultas: si ya está en seguimiento. */
  enSeguimiento: boolean;
}

/** Una URL que posiciona una consulta. */
export interface PaginaDeConsultaGsc extends MetricasGsc {
  url: string;
}
export const GSC_PAGINAS_CONSULTA_MAX = 100;
export type PaginasDeConsultaUi = SeccionUi & {
  estado: EstadoInformeGsc;
  mensaje: string | null;
  consulta: string;
  paginas: PaginaDeConsultaGsc[];
  /** Hay más URL que las mostradas (tope fijo) o Google devolvió el máximo de filas. */
  hayMas: boolean;
};

export interface PuntoSerieGsc extends MetricasGsc {
  fecha: string;
}

export interface TotalesGsc {
  actual: MetricasGsc;
  anterior: MetricasGsc | null;
}

export interface PeriodoGsc {
  from: string;
  to: string;
  /** El inicio pedido quedaba antes de lo que Search Console conserva: se ha recortado. */
  recortado: boolean;
}

export type EstadoInformeGsc = "ok" | "sin-conexion" | "modulo-apagado" | "error";

export type InformeSearchConsoleUi = SeccionUi & {
  estado: EstadoInformeGsc;
  mensaje: string | null;
  periodo: PeriodoGsc | null;
  anterior: { from: string; to: string } | null;
  granularidad: GscGranularidad;
  totales: TotalesGsc | null;
  serie: PuntoSerieGsc[];
  filas: FilaInformeGsc[];
  totalFilas: number;
  pagina: number;
  /** Google devolvió el tope de filas por petición: la lista y los totales por fila pueden estar incompletos. */
  truncado: boolean;
  /** Alguna lectura de la serie o de los totales llegó truncada: los KPI y la gráfica pueden quedar por debajo de lo real. */
  truncadoSerie: boolean;
  /** La pestaña no admite filtros (Apariencia): los filtros activos no se han aplicado. */
  filtrosIgnorados: boolean;
  puedeEnriquecer: boolean;
};

export interface CambioBusqueda {
  consulta: string;
  posicionActual: number | null;
  posicionAnterior: number | null;
  impresiones: number;
}
export interface GrupoCambios {
  total: number;
  /** Primeras filas por impresiones (tope fijo). */
  filas: CambioBusqueda[];
}
export interface CambiosBusquedasData {
  periodo: { from: string; to: string };
  anterior: { from: string; to: string };
  minimoImpresiones: number;
  /** Google devolvió el tope de filas: las consultas de la cola no se han podido clasificar. */
  truncado: boolean;
  /** El periodo anterior llegó truncado: «Consultas nuevas» no se calcula porque daría falsos positivos. */
  nuevasNoFiables: boolean;
  grupos: Record<GscCambio, GrupoCambios>;
}
export type CambiosBusquedasUi = SeccionUi & { estado: EstadoInformeGsc; mensaje: string | null; cambios: CambiosBusquedasData | null };

/** CTR esperado de una posición media (curva orientativa, ver la ayuda de la pantalla). */
export function ctrEsperado(posicion: number): number {
  if (!(posicion > 0)) return 0;
  const curva = [0.285, 0.157, 0.11, 0.08, 0.07, 0.051, 0.04, 0.032, 0.028, 0.025];
  const p = Math.round(posicion);
  if (p <= 10) return curva[p - 1] ?? 0;
  if (p <= 20) return 0.01;
  return 0.003;
}

export type NivelUmbral = "bueno" | "medio" | "malo";
/** Umbrales de color de CTR (siempre se acompañan de texto, nunca solo de color). */
export function nivelCtr(ctr: number): NivelUmbral {
  return ctr >= 0.05 ? "bueno" : ctr >= 0.02 ? "medio" : "malo";
}
export function nivelPosicion(posicion: number): NivelUmbral {
  return posicion <= 10 ? "bueno" : posicion <= 20 ? "medio" : "malo";
}
export const NIVEL_TEXTO: Record<NivelUmbral, string> = { bueno: "bueno", medio: "mejorable", malo: "bajo" };
