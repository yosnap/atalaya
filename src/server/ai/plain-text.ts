/**
 * Saneado de las respuestas del asistente cuando se pintan como texto plano.
 *
 * No sustituye a `sanitizeSummary` del informe: aquel es su contrato (un párrafo, 1 500 caracteres, sin enlaces) y
 * sigue igual. Este conserva los saltos de línea porque un plan de SEO es un listado, quita el marcado y los
 * emoticonos, y no colapsa el espaciado.
 */
export const PLAIN_TEXT_MAX_CHARS = 8_000;

/** Etiquetas HTML y comentarios: el modelo no debe poder inyectar marcado en la interfaz. */
const HTML = /<!--[\s\S]*?-->|<\/?[a-z][^>]*>/gi;
/** Enlaces explícitos. Se quitan las direcciones, no las palabras: sin esquema no hay enlace que pulsar. */
const URL_EXPLICITA = /\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi;
/** Enlaces en Markdown: `[texto](destino)` se queda en `texto`. */
const ENLACE_MD = /\[([^\]]*)\]\([^)]*\)/g;
/** Pictográficos, selectores de variación y uniones de secuencias (emoticonos y banderas). */
const PICTOGRAFICOS = /\p{Extended_Pictographic}|\uFE0F|\u200D|\u20E3/gu;

/** Quita los caracteres de control que no son salto de línea (10) ni tabulador (9). */
const sinControl = (texto: string): string =>
  Array.from(texto)
    .filter((c) => {
      const n = c.codePointAt(0) ?? 0;
      return n === 9 || n === 10 || (n >= 32 && n !== 127);
    })
    .join("");
/** Encabezados y énfasis de Markdown: se queda el texto. */
const MARCADO = [
  [/^\s{0,3}#{1,6}\s+/gm, ""],
  [/^(\s*)[-*+]\s+/gm, "$1· "],
  [/(\*\*|__)(.+?)\1/g, "$2"],
  [/(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, "$1"],
  [/(?<![\w_])_(?!\s)([^_\n]+?)_(?![\w_])/g, "$1"],
  [/`{3}[a-z]*\n?/gi, ""],
  [/`([^`\n]+)`/g, "$1"],
  [/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gm, ""],
] as const;

/**
 * Deja la respuesta como texto plano legible: sin HTML, sin enlaces, sin Markdown y sin emoticonos, con los saltos
 * de línea intactos y acotada a `PLAIN_TEXT_MAX_CHARS` por un corte en palabra. Devuelve `undefined` si no queda nada.
 */
export function sanitizePlainText(bruto: string): string | undefined {
  let texto = bruto.replace(HTML, "").replace(ENLACE_MD, "$1").replace(URL_EXPLICITA, "");
  for (const [patron, reemplazo] of MARCADO) texto = texto.replace(patron, reemplazo);
  texto = sinControl(texto.replace(PICTOGRAFICOS, ""))
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((linea) => linea.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (texto.length > PLAIN_TEXT_MAX_CHARS) {
    const corte = texto.slice(0, PLAIN_TEXT_MAX_CHARS);
    const ultimoEspacio = corte.lastIndexOf(" ");
    texto = (ultimoEspacio > PLAIN_TEXT_MAX_CHARS * 0.8 ? corte.slice(0, ultimoEspacio) : corte).trim();
  }
  return texto === "" ? undefined : texto;
}
