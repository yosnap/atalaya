import type { SeoIssueSeverity, SeoIssueTipo } from "../../shared/seo";

/**
 * Catálogo cerrado de comprobaciones de la auditoría. La clave es el nombre de la comprobación de
 * DataForSEO On-Page (`checks` de cada página); el código, la severidad y los textos son de Atalaya.
 * `problemWhen` indica con qué valor la comprobación es un problema (casi siempre `true`).
 * Textos de esta tabla: propios; lo que llega de fuera (títulos, URLs) nunca se mezcla con ellos.
 */
export interface CheckDefinition {
  code: string;
  severity: SeoIssueSeverity;
  title: string;
  advice: string;
  problemWhen: boolean;
  /** Contenido: lo arregla quien escribe. Técnico: lo arregla el código o el servidor. */
  tipo: SeoIssueTipo;
}

const c = (code: string, severity: SeoIssueSeverity, title: string, advice: string, tipo: SeoIssueTipo, problemWhen = true): [string, CheckDefinition] => [
  code,
  { code, severity, title, advice, tipo, problemWhen },
];

export const SEO_CHECKS: ReadonlyMap<string, CheckDefinition> = new Map([
  c("is_4xx_code", "critica", "La página responde con error 4xx", "Restaura la página o redirígela con un 301 a la más parecida.", "tecnico"),
  c("is_5xx_code", "critica", "La página responde con error 5xx", "Revisa el servidor: la página falla al cargarse y los buscadores no pueden leerla.", "tecnico"),
  c("is_https", "alta", "La página no se sirve por HTTPS", "Sirve la página por HTTPS y redirige la versión HTTP.", "tecnico", false),
  c("canonical_to_broken", "alta", "La URL canónica apunta a una página rota", "Corrige la etiqueta canonical para que apunte a una página que responda correctamente.", "tecnico"),
  c("broken_links", "alta", "La página enlaza a páginas rotas", "Actualiza o quita los enlaces que llevan a páginas con error.", "tecnico"),
  c("no_title", "alta", "Falta el título de la página", "Añade una etiqueta title única que describa la página.", "contenido"),
  c("no_description", "media", "Falta la meta descripción", "Añade una meta descripción propia de 120 a 160 caracteres.", "contenido"),
  c("no_h1_title", "media", "Falta el encabezado H1", "Añade un único H1 que resuma el contenido de la página.", "contenido"),
  c("duplicate_title", "media", "El título se repite en otras páginas", "Da a cada página un título distinto.", "contenido"),
  c("duplicate_content", "media", "El contenido está duplicado en otra página", "Unifica las páginas duplicadas o indica la principal con canonical.", "contenido"),
  c("redirect_chain", "media", "Cadena de redirecciones", "Redirige directamente a la URL final, sin pasos intermedios.", "tecnico"),
  c("canonical_to_redirect", "media", "La URL canónica apunta a una redirección", "Apunta la canonical a la URL final.", "tecnico"),
  c("broken_resources", "media", "La página carga recursos rotos", "Corrige o quita las imágenes, hojas de estilo o scripts que fallan.", "tecnico"),
  c("high_loading_time", "media", "La página tarda mucho en cargar", "Reduce el peso y optimiza imágenes y scripts.", "tecnico"),
  c("is_orphan_page", "media", "Página sin enlaces internos", "Enlaza la página desde otras de la web o retírala.", "contenido"),
  c("title_too_long", "baja", "El título es demasiado largo", "Acórtalo para que no se corte en los resultados (unos 60 caracteres).", "contenido"),
  c("title_too_short", "baja", "El título es demasiado corto", "Amplíalo con las palabras que describen la página.", "contenido"),
  c("duplicate_description", "baja", "La meta descripción se repite en otras páginas", "Escribe una descripción distinta para cada página.", "contenido"),
  c("low_content_rate", "baja", "Poco texto respecto al código", "Añade contenido útil a la página.", "contenido"),
  c("no_image_alt", "baja", "Imágenes sin texto alternativo", "Añade un atributo alt descriptivo a las imágenes.", "contenido"),
  c("has_meta_refresh_redirect", "baja", "Redirección con meta refresh", "Sustituye la meta refresh por una redirección 301 del servidor.", "tecnico"),
  c("high_waiting_time", "baja", "El servidor tarda en responder", "Mejora la respuesta del servidor (caché, base de datos, alojamiento).", "tecnico"),
  c("large_page_size", "baja", "La página pesa demasiado", "Comprime y reduce los recursos de la página.", "tecnico"),
  c("no_content_encoding", "baja", "Sin compresión del contenido", "Activa la compresión gzip o brotli en el servidor.", "tecnico"),
  c("seo_friendly_url", "baja", "La URL no es amigable", "Usa URLs cortas, legibles y sin parámetros innecesarios.", "tecnico", false),
  c("irrelevant_title", "baja", "El título no se corresponde con el contenido", "Ajusta el título al contenido real de la página.", "contenido"),
  c("irrelevant_description", "baja", "La descripción no se corresponde con el contenido", "Ajusta la descripción al contenido real de la página.", "contenido"),
  c("deprecated_html_tags", "baja", "Usa etiquetas HTML obsoletas", "Sustituye las etiquetas obsoletas por equivalentes actuales.", "tecnico"),
]);

/** Comprobaciones de DataForSEO que no son problemas: valores informativos o solapados con otra comprobación del catálogo. */
export const IGNORED_CHECKS: ReadonlySet<string> = new Set([
  "is_broken",
  "is_redirect",
  "is_www",
  "is_http",
  "is_link",
  "is_4xx_code_resource",
  "has_html_doctype",
  "canonical",
  "has_micromarkup",
  "has_micromarkup_errors",
  "flash",
  "frame",
  "lorem_ipsum",
  "seo_friendly_url_characters_check",
  "seo_friendly_url_dynamic_check",
  "seo_friendly_url_keywords_check",
  "seo_friendly_url_relative_length_check",
  "no_image_title",
  "no_favicon",
  "from_sitemap",
]);

/** Código del grupo que recoge las comprobaciones que el catálogo no conoce. */
export const OTHER_CHECK_CODE = "otro";
export const OTHER_CHECK: CheckDefinition = {
  code: OTHER_CHECK_CODE,
  severity: "baja",
  title: "Otras comprobaciones señaladas",
  advice: "Datos SEO avanzados ha marcado comprobaciones que Atalaya aún no clasifica; el detalle indica cuáles.",
  problemWhen: true,
  // Señal del rastreador, no de redacción: se trata como técnico y la clasificación es provisional.
  tipo: "tecnico",
};

export function checkDefinition(code: string): CheckDefinition | undefined {
  return code === OTHER_CHECK_CODE ? OTHER_CHECK : SEO_CHECKS.get(code);
}
