/**
 * Catálogo único de filtros del rastreador de páginas: de él salen el menú, los recuentos y la lista.
 * El predicado SQL de cada clave vive en el servidor (`src/server/seo/crawler-read.ts`) y su tipo exige
 * que no falte ninguna. Los umbrales son fijos y visibles aquí.
 */

export const UMBRALES_RASTREADOR = {
  tituloMin: 30,
  tituloMax: 60,
  descripcionMin: 70,
  descripcionMax: 160,
  lentaMs: 3000,
  ligeraPalabras: 300,
  profundaClics: 3,
  imagenPesadaBytes: 200 * 1024,
} as const;

export const PANTALLAS_RASTREADOR = ["paginas", "enlaces", "imagenes"] as const;
export type PantallaRastreador = (typeof PANTALLAS_RASTREADOR)[number];

export const GRAVEDADES_FILTRO = ["grave", "medio", "informativo", "positivo", "neutro"] as const;
export type GravedadFiltro = (typeof GRAVEDADES_FILTRO)[number];

export interface FiltroRastreador {
  clave: string;
  etiqueta: string;
  grupo: string;
  gravedad: GravedadFiltro;
  /** Cuenta como problema para «Todos los problemas». */
  problema: boolean;
  /** Criterio en palabras, visible junto al filtro. */
  criterio: string;
}

const f = (clave: string, etiqueta: string, grupo: string, gravedad: GravedadFiltro, criterio: string, problema = gravedad === "grave" || gravedad === "medio"): FiltroRastreador => ({ clave, etiqueta, grupo, gravedad, problema, criterio });
const U = UMBRALES_RASTREADOR;

export const FILTROS_PAGINAS = [
  f("todas", "Todas las páginas", "Descripción general", "neutro", "Todas las páginas HTML rastreadas."),
  f("todos-problemas", "Todos los problemas", "Descripción general", "neutro", "Páginas que cumplen al menos un filtro de problema.", false),
  f("exito-2xx", "Éxito (2xx)", "Códigos de respuesta", "positivo", "Responden con un código 2xx."),
  f("redirecciones-3xx", "Redirecciones (3xx)", "Códigos de respuesta", "informativo", "Responden con un código 3xx.", false),
  f("errores-cliente-4xx", "Errores del cliente (4xx)", "Códigos de respuesta", "grave", "Responden con un código 4xx."),
  f("errores-servidor-5xx", "Errores del servidor (5xx)", "Códigos de respuesta", "grave", "Responden con un código 5xx."),
  f("lentas", "Páginas lentas", "Rendimiento y contenido", "medio", `Tardan más de ${U.lentaMs / 1000} s en responder.`),
  f("contenido-ligero", "Contenido ligero", "Rendimiento y contenido", "medio", `Menos de ${U.ligeraPalabras} palabras.`),
  f("profundas", "Páginas profundas", "Rendimiento y contenido", "informativo", `A más de ${U.profundaClics} clics de la portada.`, false),
  f("titulo-faltante", "Título faltante", "Títulos", "grave", "Sin etiqueta de título."),
  f("titulo-corto", "Título corto", "Títulos", "medio", `Menos de ${U.tituloMin} caracteres.`),
  f("titulo-largo", "Título largo", "Títulos", "medio", `Más de ${U.tituloMax} caracteres.`),
  f("titulo-duplicado", "Título duplicado", "Títulos", "medio", "Otra página tiene el mismo título."),
  f("descripcion-faltante", "Falta descripción", "Metadescripciones", "grave", "Sin metadescripción."),
  f("descripcion-breve", "Descripción breve", "Metadescripciones", "medio", `Menos de ${U.descripcionMin} caracteres.`),
  f("descripcion-larga", "Descripción larga", "Metadescripciones", "medio", `Más de ${U.descripcionMax} caracteres.`),
  f("descripcion-duplicada", "Descripción duplicada", "Metadescripciones", "medio", "Otra página tiene la misma descripción."),
  f("h1-faltante", "Falta H1", "Encabezados", "grave", "Sin encabezado H1."),
  f("h1-multiple", "Múltiple H1", "Encabezados", "medio", "Más de un encabezado H1."),
  f("h1-duplicado", "Duplicado H1", "Encabezados", "medio", "Otra página tiene el mismo H1."),
  f("h2-faltante", "Falta H2", "Encabezados", "informativo", "Sin encabezados H2.", false),
  f("canonical-faltante", "Falta Canonical", "Canonicals", "medio", "Sin URL canónica."),
  f("canonical-distinta", "Canonical no coincide", "Canonicals", "medio", "La canónica apunta a otra URL."),
  f("canonical-duplicada", "Duplicado Canonical", "Canonicals", "medio", "Otra página declara la misma canónica."),
  f("con-esquema", "Tiene esquema", "Datos estructurados", "positivo", "Declara datos estructurados."),
  f("sin-esquema", "Esquema faltante", "Datos estructurados", "informativo", "No declara datos estructurados.", false),
  f("og-incompletas", "Etiquetas OG incompletas", "Etiquetas sociales", "medio", "Falta alguna de og:title, og:description u og:image."),
  f("twitter-incompleta", "Tarjeta de Twitter incompleta", "Etiquetas sociales", "informativo", "Falta twitter:card o twitter:title.", false),
  f("imagenes-sin-alt", "Faltan imágenes alternativas", "Imágenes", "medio", "Contiene imágenes sin texto alternativo."),
  f("no-indexables", "No indexables", "Indexabilidad", "informativo", "No se pueden indexar; las comprobaciones de contenido no las cuentan.", false),
  f("no-indexable-estado", "No indexable: código distinto de 2xx", "Indexabilidad", "informativo", "Responden con un código que no es 2xx.", false),
  f("no-indexable-robots", "No indexable: bloqueada por robots.txt", "Indexabilidad", "informativo", "El robots.txt impide rastrearla.", false),
  f("no-indexable-noindex", "No indexable: noindex", "Indexabilidad", "informativo", "Lleva noindex en la meta robots o en X-Robots-Tag.", false),
  f("no-indexable-canonica", "No indexable: canónica a otra URL", "Indexabilidad", "informativo", "Su canónica apunta a otra URL.", false),
] as const satisfies readonly FiltroRastreador[];

export const FILTROS_ENLACES = [
  f("todos", "Todos los enlaces", "Descripción general", "neutro", "Destinos únicos enlazados desde las páginas rastreadas."),
  f("todos-problemas", "Todos los problemas", "Descripción general", "neutro", "Destinos rotos, con error o con alguna ancla vacía.", false),
  f("interno", "Interno", "Alcance", "neutro", "Destino en el mismo dominio."),
  f("externo", "Externo", "Alcance", "neutro", "Destino en otro dominio."),
  f("exito-2xx", "Éxito (2xx)", "Códigos de respuesta", "positivo", "El destino responde 2xx."),
  f("redirecciones-3xx", "Redirecciones (3xx)", "Códigos de respuesta", "informativo", "El destino responde 3xx.", false),
  f("errores-cliente-4xx", "Errores del cliente (4xx)", "Códigos de respuesta", "grave", "El destino responde 4xx."),
  f("errores-servidor-5xx", "Errores del servidor (5xx)", "Códigos de respuesta", "grave", "El destino responde 5xx."),
  f("roto", "Roto", "Códigos de respuesta", "grave", "El rastreador lo marca como roto."),
  f("ancla-vacia", "Ancla vacía", "Texto ancla", "medio", "Alguna aparición sin texto."),
  f("no-seguir", "No seguir", "Atributos", "informativo", "Alguna aparición con nofollow.", false),
  f("dofollow", "Dofollow", "Atributos", "neutro", "Alguna aparición que transmite autoridad."),
  f("correo-telefono", "Correo y teléfono", "Enlaces especiales", "neutro", "Enlaces mailto o tel."),
] as const satisfies readonly FiltroRastreador[];

export const FILTROS_IMAGENES = [
  f("todas", "Todas las imágenes", "Descripción general", "neutro", "Imágenes únicas de las páginas rastreadas."),
  f("todos-problemas", "Todos los problemas", "Descripción general", "neutro", "Rotas, sin texto alternativo o pesadas.", false),
  f("falta-alt", "Falta Alt", "Texto alternativo", "medio", "Alguna aparición sin texto alternativo."),
  f("tiene-alt", "Tiene Alt", "Texto alternativo", "positivo", "Alguna aparición con texto alternativo."),
  f("sin-dimensiones", "Sin dimensiones", "Dimensiones", "informativo", "Sin ancho o alto conocidos.", false),
  f("con-dimensiones", "Con dimensiones", "Dimensiones", "neutro", "Ancho y alto conocidos."),
  f("exito-2xx", "Éxito (2xx)", "Códigos de respuesta", "positivo", "Responde 2xx."),
  f("redirecciones-3xx", "Redirecciones (3xx)", "Códigos de respuesta", "informativo", "Responde 3xx.", false),
  f("errores-cliente-4xx", "Errores del cliente (4xx)", "Códigos de respuesta", "grave", "Responde 4xx."),
  f("errores-servidor-5xx", "Errores del servidor (5xx)", "Códigos de respuesta", "grave", "Responde 5xx."),
  f("roto", "Roto", "Códigos de respuesta", "grave", "El rastreador la marca como rota."),
  f("externa", "Externa", "Fuente y formato", "neutro", "Alojada en otro dominio."),
  f("svg", "SVG", "Fuente y formato", "neutro", "Formato SVG."),
  f("pesadas", "Pesadas", "Peso", "medio", `Más de ${Math.round(U.imagenPesadaBytes / 1024)} KB.`),
] as const satisfies readonly FiltroRastreador[];

export const CATALOGO_RASTREADOR = { paginas: FILTROS_PAGINAS, enlaces: FILTROS_ENLACES, imagenes: FILTROS_IMAGENES } as const;

export type ClaveFiltroPagina = (typeof FILTROS_PAGINAS)[number]["clave"];
export type ClaveFiltroEnlace = (typeof FILTROS_ENLACES)[number]["clave"];
export type ClaveFiltroImagen = (typeof FILTROS_IMAGENES)[number]["clave"];

export const CLAVES_PAGINAS = FILTROS_PAGINAS.map((x) => x.clave) as ClaveFiltroPagina[];
export const CLAVES_ENLACES = FILTROS_ENLACES.map((x) => x.clave) as ClaveFiltroEnlace[];
export const CLAVES_IMAGENES = FILTROS_IMAGENES.map((x) => x.clave) as ClaveFiltroImagen[];

/** Filtros del catálogo que no se ofrecen y por qué: la señal no se captura o es débil. */
export const FILTROS_OMITIDOS: Record<PantallaRastreador, { etiqueta: string; motivo: string }[]> = {
  paginas: [
    { etiqueta: "Idioma no coincidente", motivo: "El idioma de la página no se captura en el rastreo." },
    { etiqueta: "Proporción de contenido baja", motivo: "Señal débil: se descarta." },
    { etiqueta: "Encabezados vacíos y saltos de cabeza", motivo: "Solo se guarda el recuento de H1 y H2, no la estructura completa." },
    { etiqueta: "Faltan etiquetas OG y Twitter por separado", motivo: "Solo se guarda si el conjunto está completo." },
    { etiqueta: "Cabeceras de seguridad (HSTS, CSP, X-Frame, tipo de contenido)", motivo: "Las cabeceras de respuesta no se capturan." },
  ],
  enlaces: [{ etiqueta: "Objetivo en blanco", motivo: "El atributo target no se captura." }],
  imagenes: [
    { etiqueta: "Data URI", motivo: "Las imágenes incrustadas no se guardan." },
    { etiqueta: "Tiene srcset y sin srcset", motivo: "El atributo srcset no se captura." },
  ],
};

export const ORDENES_PAGINAS = ["posicion", "url", "codigo", "tiempo", "palabras", "profundidad", "entrantes"] as const;
export type OrdenPaginas = (typeof ORDENES_PAGINAS)[number];
export const SENTIDOS = ["asc", "desc"] as const;
export type Sentido = (typeof SENTIDOS)[number];
export const TAMANO_PAGINA_RASTREADOR = 50;

export const ORDENES_ENLACES = ["url", "usos", "codigo"] as const;
export type OrdenEnlaces = (typeof ORDENES_ENLACES)[number];
export const ORDENES_IMAGENES = ["url", "usos", "codigo", "tamano"] as const;
export type OrdenImagenes = (typeof ORDENES_IMAGENES)[number];
/** Tope de apariciones que lista el panel «Páginas de origen» de un destino. */
export const TOPE_ORIGENES = 200;
