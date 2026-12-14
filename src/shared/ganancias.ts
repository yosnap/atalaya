import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";
import type { EstadoInformeGsc } from "./search-console-ui";

/**
 * Definiciones y umbrales de «Ganancias rápidas». Es el único sitio donde viven: el servidor clasifica con estos
 * números y la pantalla los muestra tal cual, así que ajustar uno cambia las dos cosas a la vez.
 */
export const UMBRALES = {
  /** Impresiones mínimas, en cada periodo, para que una consulta o página cuente (mismo valor que «Cambios en búsquedas»). */
  impresionesMinimas: 10,
  /** Filas que se envían por vista (el total real va aparte). */
  filasPorVista: 100,
  perdidas: { impresionesPrevias: 50 },
  caidas: { clicsPrevios: 10, caidaMinima: 0.3 },
  ctr: { impresiones: 200, posicionMaxima: 10, fraccionDelEsperado: 0.5 },
  visibilidad: { impresionesPrevias: 100, subidaImpresiones: 0.3, subidaMaximaClics: 0.05 },
  deterioro: { impresionesPrevias: 100, puestosPerdidos: 2, caidaImpresiones: 0.2 },
  segundaPagina: { impresiones: 50, desde: 10, hasta: 20 },
  nuevas: { impresiones: 50, posicionMaxima: 20 },
  ascensos: { clicsPrevios: 1, subidaMinima: 0.3, clicsMinimosGanados: 5 },
  /** Cruces consulta x página: la segunda URL de una consulta cuenta si concentra al menos `cuotaSegunda` de sus impresiones. */
  canibalizacion: { impresiones: 50, impresionesPorUrl: 10, cuotaSegunda: 0.2, urlsMostradas: 5 },
  distancia: { impresiones: 50, desde: 8, hasta: 20 },
  contenido: { impresiones: 50, posicionMinima: 20 },
  /** Enlaces internos: pares con demanda y posición mejorable cuya página recibe pocos enlaces internos según el último rastreo. */
  enlacesInternos: { impresiones: 50, posicionDesde: 4, posicionHasta: 20, entrantesMaximos: 2, rastreoDiasMax: 30 },
  /** Fallos de rastreo: páginas con error (4xx, 5xx o sin respuesta) que todavía reciben impresiones. */
  fallos: { impresiones: 10 },
  /** Trampas de rastreo: rutas con muchas URLs que solo cambian por parámetros (facetas, filtros, seguimiento) o por número de página. */
  trampas: { variantesConParametros: 10, variantesPaginadas: 30 },
  /** Redirecciones desperdiciadas: URLs internas que redirigen y siguen recibiendo enlaces internos o impresiones. */
  redirecciones: { impresiones: 10, enlaces: 3 },
} as const;

export const GANANCIAS_VISTAS = [
  "consultas-perdidas",
  "consultas-que-caen",
  "paginas-que-caen",
  "ctr-oportunidades",
  "visibilidad-sin-clics",
  "deterioro-del-contenido",
  "palabras-segunda-pagina",
  "nuevas-oportunidades",
  "consultas-crecientes",
  "paginas-en-ascenso",
  "riesgos-de-canibalizacion",
  "paginas-distancia-sorprendente",
  "oportunidades-de-contenido",
  "oportunidades-enlaces-internos",
  "fallos-de-rastreo",
  "trampas-de-rastreo",
  "redirecciones-desperdiciadas",
] as const;
export type GananciaVista = (typeof GANANCIAS_VISTAS)[number];
export const GANANCIA_VISTA_DEFECTO: GananciaVista = GANANCIAS_VISTAS[0];

export type NivelGanancia = "grave" | "medio" | "informativo" | "positivo";
export type ColumnaGanancia = "clics" | "clicsAnterior" | "impresiones" | "impresionesAnterior" | "ctr" | "posicion" | "posicionAnterior" | "potencial" | "enlacesEntrantes" | "codigo" | "destino" | "variantes";

export const COLUMNA_GANANCIA_ETIQUETA: Record<ColumnaGanancia, string> = {
  clics: "Clics",
  clicsAnterior: "Clics anteriores",
  impresiones: "Impresiones",
  impresionesAnterior: "Impresiones anteriores",
  ctr: "CTR",
  posicion: "Posición",
  posicionAnterior: "Posición anterior",
  potencial: "Clics que faltan",
  enlacesEntrantes: "Enlaces internos entrantes",
  codigo: "Código",
  destino: "Redirige a",
  variantes: "URLs rastreadas",
};

export interface DefinicionGanancia {
  slug: GananciaVista;
  etiqueta: string;
  nivel: NivelGanancia;
  /** `cruce`: filas consulta x página; la consulta es la clave y la página va aparte. */
  dimension: "consulta" | "pagina" | "cruce";
  descripcion: string;
  /** Regla exacta con los umbrales vigentes: es lo que se enseña bajo el título de la vista. */
  criterio: string;
  columnas: readonly ColumnaGanancia[];
}

const pct = (n: number) => `${Math.round(n * 100)} %`;
const U = UMBRALES;

export const GANANCIAS_CATALOGO: readonly DefinicionGanancia[] = [
  {
    slug: "consultas-perdidas",
    etiqueta: "Consultas perdidas",
    nivel: "grave",
    dimension: "consulta",
    descripcion: "Consultas que traían tráfico y han dejado de aparecer.",
    criterio: `Al menos ${U.perdidas.impresionesPrevias} impresiones en el periodo anterior y menos de ${U.impresionesMinimas} ahora (o ninguna fila).`,
    columnas: ["clicsAnterior", "impresionesAnterior", "posicionAnterior"],
  },
  {
    slug: "consultas-que-caen",
    etiqueta: "Consultas que caen",
    nivel: "grave",
    dimension: "consulta",
    descripcion: "Consultas que siguen apareciendo pero reciben bastantes menos clics.",
    criterio: `Al menos ${U.caidas.clicsPrevios} clics en el periodo anterior y una caída de ${pct(U.caidas.caidaMinima)} o más, con ${U.impresionesMinimas} impresiones o más en ambos periodos.`,
    columnas: ["clics", "clicsAnterior", "posicion", "posicionAnterior"],
  },
  {
    slug: "paginas-que-caen",
    etiqueta: "Páginas que caen",
    nivel: "grave",
    dimension: "pagina",
    descripcion: "Páginas que reciben bastantes menos clics que en el periodo anterior.",
    criterio: `Al menos ${U.caidas.clicsPrevios} clics en el periodo anterior y una caída de ${pct(U.caidas.caidaMinima)} o más. Una página que ahora falta o tiene menos de ${U.impresionesMinimas} impresiones cuenta como 0 clics.`,
    columnas: ["clics", "clicsAnterior", "posicion", "posicionAnterior"],
  },
  {
    slug: "ctr-oportunidades",
    etiqueta: "CTR: oportunidades",
    nivel: "medio",
    dimension: "consulta",
    descripcion: "Consultas bien posicionadas cuyo título y descripción atraen menos clics de los esperados.",
    criterio: `Posición ${U.ctr.posicionMaxima} o mejor, al menos ${U.ctr.impresiones} impresiones y un CTR por debajo del ${pct(U.ctr.fraccionDelEsperado)} del esperado para esa posición.`,
    columnas: ["clics", "impresiones", "ctr", "posicion", "potencial"],
  },
  {
    slug: "visibilidad-sin-clics",
    etiqueta: "Más visibilidad, mismos clics",
    nivel: "medio",
    dimension: "consulta",
    descripcion: "La visibilidad aumenta pero los clics se estancan.",
    criterio: `Al menos ${U.visibilidad.impresionesPrevias} impresiones antes, un aumento de impresiones del ${pct(U.visibilidad.subidaImpresiones)} o más y clics que suben menos del ${pct(U.visibilidad.subidaMaximaClics)} (o bajan).`,
    columnas: ["impresiones", "impresionesAnterior", "clics", "clicsAnterior"],
  },
  {
    slug: "deterioro-del-contenido",
    etiqueta: "Deterioro del contenido",
    nivel: "medio",
    dimension: "pagina",
    descripcion: "Páginas que pierden posición y visibilidad a la vez: candidatas a actualizar.",
    criterio: `Al menos ${U.deterioro.impresionesPrevias} impresiones antes, ${U.deterioro.puestosPerdidos} puestos o más perdidos y ${pct(U.deterioro.caidaImpresiones)} o más de caída de impresiones.`,
    columnas: ["posicion", "posicionAnterior", "impresiones", "impresionesAnterior", "clics"],
  },
  {
    slug: "palabras-segunda-pagina",
    etiqueta: "Palabras clave de la segunda página",
    nivel: "informativo",
    dimension: "consulta",
    descripcion: "Consultas justo fuera del top 10: un empujón las llevaría a la primera página.",
    criterio: `Posición media por encima del ${U.segundaPagina.desde} y hasta el ${U.segundaPagina.hasta}, con al menos ${U.segundaPagina.impresiones} impresiones.`,
    columnas: ["posicion", "impresiones", "clics", "ctr"],
  },
  {
    slug: "nuevas-oportunidades",
    etiqueta: "Nuevas oportunidades de visibilidad",
    nivel: "informativo",
    dimension: "consulta",
    descripcion: "Consultas que antes no tenían presencia y ya reciben impresiones.",
    criterio: `Menos de ${U.impresionesMinimas} impresiones en el periodo anterior (o ninguna), al menos ${U.nuevas.impresiones} ahora y posición ${U.nuevas.posicionMaxima} o mejor.`,
    columnas: ["impresiones", "posicion", "clics", "ctr"],
  },
  {
    slug: "consultas-crecientes",
    etiqueta: "Consultas crecientes",
    nivel: "positivo",
    dimension: "consulta",
    descripcion: "Consultas que reciben bastantes más clics que antes.",
    criterio: `Al menos ${U.ascensos.clicsPrevios} clic antes, una subida de ${pct(U.ascensos.subidaMinima)} o más y al menos ${U.ascensos.clicsMinimosGanados} clics más, con ${U.impresionesMinimas} impresiones o más en ambos periodos.`,
    columnas: ["clics", "clicsAnterior", "posicion", "posicionAnterior"],
  },
  {
    slug: "paginas-en-ascenso",
    etiqueta: "Páginas en ascenso",
    nivel: "positivo",
    dimension: "pagina",
    descripcion: "Páginas que reciben bastantes más clics que antes.",
    criterio: `Al menos ${U.ascensos.clicsPrevios} clic antes, una subida de ${pct(U.ascensos.subidaMinima)} o más y al menos ${U.ascensos.clicsMinimosGanados} clics más, con ${U.impresionesMinimas} impresiones o más en ambos periodos.`,
    columnas: ["clics", "clicsAnterior", "posicion", "posicionAnterior"],
  },
  {
    slug: "riesgos-de-canibalizacion",
    etiqueta: "Riesgos de canibalización",
    nivel: "grave",
    dimension: "cruce",
    descripcion: "Consultas que posicionan varias URLs propias a la vez y se reparten las impresiones.",
    criterio: `Consultas con ${U.canibalizacion.impresiones} impresiones o más en las que al menos dos URLs suman ${U.canibalizacion.impresionesPorUrl} impresiones o más y la segunda concentra el ${pct(U.canibalizacion.cuotaSegunda)} o más de las impresiones de la consulta. Se cuentan las URLs tal como las devuelve Google (con o sin barra final o parámetros son URLs distintas).`,
    columnas: ["clics", "impresiones", "posicion"],
  },
  {
    slug: "paginas-distancia-sorprendente",
    etiqueta: "Páginas de distancia sorprendente",
    nivel: "informativo",
    dimension: "cruce",
    descripcion: "Páginas que posicionan una consulta justo detrás del top 10 o al final de la primera página: un empujón a esa página basta.",
    criterio: `Pares consulta y página con ${U.distancia.impresiones} impresiones o más y posición media de ${U.distancia.desde} a ${U.distancia.hasta} (ambas incluidas).`,
    columnas: ["clics", "impresiones", "ctr", "posicion"],
  },
  {
    slug: "oportunidades-de-contenido",
    etiqueta: "Nuevas oportunidades de contenido",
    nivel: "informativo",
    dimension: "cruce",
    descripcion: "Consultas nuevas con demanda real a las que ninguna página responde bien: candidatas a contenido nuevo.",
    criterio: `Menos de ${U.impresionesMinimas} impresiones en el periodo anterior (o ninguna), ${U.contenido.impresiones} o más ahora entre todas las URLs y ninguna URL mejor que la posición ${U.contenido.posicionMinima}.`,
    columnas: ["clics", "impresiones", "ctr", "posicion"],
  },
  {
    slug: "oportunidades-enlaces-internos",
    etiqueta: "Oportunidades de enlaces internos",
    nivel: "informativo",
    dimension: "cruce",
    descripcion: "Páginas con demanda en una consulta y posición mejorable que casi nadie enlaza desde el resto de la web: enlazarlas desde páginas relacionadas les da fuerza.",
    criterio: `Pares consulta y página con ${U.enlacesInternos.impresiones} impresiones o más, posición media de ${U.enlacesInternos.posicionDesde} a ${U.enlacesInternos.posicionHasta} y ${U.enlacesInternos.entrantesMaximos} enlaces internos entrantes o menos en el último rastreo. Una fila por página, con su consulta de más impresiones. Las páginas que el último rastreo no encontró o que no respondieron con 2xx no se listan.`,
    columnas: ["impresiones", "posicion", "enlacesEntrantes"],
  },
  {
    slug: "fallos-de-rastreo",
    etiqueta: "Fallos de rastreo",
    nivel: "grave",
    dimension: "pagina",
    descripcion: "Páginas que fallan al rastrearlas y a las que Google sigue enviando búsquedas: cada visita que llega se pierde.",
    criterio: `Páginas del último rastreo con error (código 4xx o 5xx; no cuentan 401, 403 ni 429, que indican bloqueo o límite, ni las páginas sin respuesta) y ${U.fallos.impresiones} impresiones o más en Search Console en el periodo. Las URLs se casan sin esquema, sin www. y con la normalización del rastreador.`,
    columnas: ["codigo", "clics", "impresiones", "posicion", "enlacesEntrantes"],
  },
  {
    slug: "trampas-de-rastreo",
    etiqueta: "Trampas de rastreo",
    nivel: "medio",
    dimension: "pagina",
    descripcion: "Rutas que generan muchísimas URLs casi iguales y diluyen el rastreo de Google.",
    criterio: `Rutas con ${U.trampas.variantesConParametros} URLs rastreadas o más que solo cambian por parámetros de la dirección (filtros, orden, seguimiento), o ${U.trampas.variantesPaginadas} o más que solo cambian por el número de página (/page/N). Las impresiones son las que Search Console atribuye a esas URLs.`,
    columnas: ["variantes", "impresiones", "clics"],
  },
  {
    slug: "redirecciones-desperdiciadas",
    etiqueta: "Redirecciones desperdiciadas",
    nivel: "medio",
    dimension: "pagina",
    descripcion: "URLs internas que redirigen y siguen recibiendo enlaces de la web o búsquedas: enlazar o posicionar el destino final ahorra un salto.",
    criterio: `URLs internas del último rastreo que responden con redirección (3xx) y reciben ${U.redirecciones.enlaces} enlaces internos o más, o ${U.redirecciones.impresiones} impresiones o más en Search Console en el periodo. Las URLs se casan sin esquema, sin www. y con la normalización del rastreador.`,
    columnas: ["codigo", "destino", "enlacesEntrantes", "impresiones", "clics"],
  },
];

/** Vistas que se calculan con el último rastreo con detalle de la web (el servidor lee su inventario solo si hace falta). */
const VISTAS_DE_RASTREO: readonly GananciaVista[] = ["oportunidades-enlaces-internos", "fallos-de-rastreo", "trampas-de-rastreo", "redirecciones-desperdiciadas"];
export const usaRastreo = (vista: GananciaVista): boolean => VISTAS_DE_RASTREO.includes(vista);

export const definicionDeVista = (slug: GananciaVista): DefinicionGanancia => GANANCIAS_CATALOGO.find((d) => d.slug === slug)!;

/** Un tipo inexistente o ausente cae a la primera vista. */
export function vistaDesdeUrl(valor: unknown): GananciaVista {
  return (GANANCIAS_VISTAS as readonly string[]).includes(valor as string) ? (valor as GananciaVista) : GANANCIA_VISTA_DEFECTO;
}

/** `tipo` llega en bruto: la ruta lo normaliza y registra si es inválido (`tipoGananciasInvalido`). */
export const busquedaGananciasSchema = z.object({
  tipo: z.string().max(100).optional(),
});

/** El valor de `?tipo=` si no es una vista conocida; `undefined` si falta o es válido. */
export function tipoGananciasInvalido(valor: unknown): string | undefined {
  if (valor === undefined || (GANANCIAS_VISTAS as readonly string[]).includes(valor as string)) return undefined;
  return String(valor).slice(0, 100);
}
export type BusquedaGanancias = z.infer<typeof busquedaGananciasSchema>;

/** `cruce`: la vista activa es de cruce y hace falta la lectura consulta x página. */
export const entradaGanancias = z.object({ siteId: z.uuid(), cruce: z.boolean().optional(), enlaces: z.boolean().optional() });
export const entradaTipoInvalido = z.object({ siteId: z.uuid(), tipo: z.string().max(100) });

/** Una URL de una consulta que se reparte entre varias (canibalización). */
export interface UrlGanancia {
  url: string;
  clics: number;
  impresiones: number;
  posicion: number | null;
}

export interface FilaGanancia {
  /** Consulta o URL de la página. */
  clave: string;
  /** Solo en los cruces: la página de la fila (distancia sorprendente y contenido: la mejor posicionada). */
  pagina: string | null;
  /** Solo en canibalización: las URLs de la consulta por impresiones (hasta `canibalizacion.urlsMostradas`). */
  urls: UrlGanancia[] | null;
  /** Solo en canibalización: cuántas URLs tiene la consulta en total. */
  urlsTotal: number | null;
  clics: number;
  clicsAnterior: number | null;
  impresiones: number;
  impresionesAnterior: number | null;
  ctr: number;
  posicion: number | null;
  posicionAnterior: number | null;
  /** Solo «CTR: oportunidades»: clics que faltan para llegar al CTR esperado de la posición. */
  potencial: number | null;
  /** Solo «Oportunidades de enlaces internos»: enlaces internos entrantes de la página en el último rastreo. */
  enlacesEntrantes: number | null;
  /** Solo en las vistas de rastreo: código de respuesta de la página (`null`: sin respuesta o no aplica). */
  codigo: number | null;
  /** Solo «Redirecciones desperdiciadas»: destino final de la redirección si el rastreo lo guardó. */
  destino: string | null;
  /** Solo «Trampas de rastreo»: URLs rastreadas de la ruta que solo cambian por parámetros o paginación. */
  variantes: number | null;
}

export interface ResultadoVista {
  total: number;
  filas: FilaGanancia[];
  /** `false` cuando la lectura de Google llegó truncada y la ausencia de filas no prueba nada: no se lista. */
  fiable: boolean;
  /** La lectura de la que depende llegó truncada: el recuento es un mínimo («≥N»). */
  incompleto: boolean;
  /** Vista de cruce cuya lectura no se ha pedido todavía (solo se lee al abrir una vista de cruce): no hay cifra. */
  sinCalcular?: boolean;
  /** La vista cruza con el rastreador y la web no tiene ningún rastreo con detalle guardado: no hay cifra. */
  sinRastreo?: boolean;
  /** Páginas con demanda y posición mejorable que se descartaron porque el rastreo no las conoce (no casan por URL). */
  descartadas?: number;
}

export interface GananciasData {
  periodo: { from: string; to: string };
  anterior: { from: string; to: string };
  /** Alguna lectura llegó con el máximo de filas: los recuentos pueden quedarse cortos. */
  truncado: boolean;
  /** Fecha (ISO) del rastreo con el que se cruzan las vistas de rastreo; `null` sin rastreo o sin leerlo. */
  rastreoFecha: string | null;
  /** El rastreo con el que se cruza tiene el detalle, los enlaces o las apariciones truncados: sus cifras son un mínimo y no se lista nada. */
  rastreoIncompleto: boolean;
  /** El rastreo es anterior a {@link UMBRALES.enlacesInternos.rastreoDiasMax} días. */
  rastreoAntiguo: boolean;
  /** Falló la lectura del inventario del rastreo (el resto de vistas no se ve afectado). */
  rastreoError: boolean;
  vistas: Record<GananciaVista, ResultadoVista>;
}

export type GananciasUi = SeccionUi & { estado: EstadoInformeGsc; mensaje: string | null; ganancias: GananciasData | null };

/** Dato externo: solo se enlaza si es http(s). */
export function esUrlHttp(valor: string): boolean {
  try {
    const { protocol } = new URL(valor);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** La vista necesita la lectura consulta x página. */
export const esVistaDeCruce = (vista: GananciaVista): boolean => definicionDeVista(vista).dimension === "cruce";
