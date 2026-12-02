import type { CheckedTag } from "../../../shared/tag-check";

export interface DetectedTag {
  present: boolean;
  /** Identificadores hallados (acotados por expresión regular); Clarity puede estar presente sin id legible. */
  ids: string[];
}
export type DetectedTags = Record<CheckedTag, DetectedTag>;

const MAX_IDS = 10;
const GTM_ID = /(?<![A-Za-z0-9_-])GTM-[A-Z0-9]{4,10}(?![A-Za-z0-9])/g;
const GA4_ID = /(?<![A-Za-z0-9_-])G-[A-Z0-9]{4,20}(?![A-Za-z0-9])/g;
const CLARITY_SCRIPT = /clarity\.ms\/tag\//i;
const CLARITY_URL_ID = /clarity\.ms\/tag\/([a-z0-9]{4,32})(?![a-z0-9"'])/gi;
const CLARITY_SNIPPET_ID = /["']clarity["']\s*,\s*["']script["']\s*,\s*["']([a-z0-9]{4,32})["']/gi;
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const FRAME = /<iframe\b([^>]*)>/gi;
const SRC = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

const unicos = (ids: Iterable<string>) => [...new Set(ids)].slice(0, MAX_IDS);

/**
 * Parte del HTML donde de verdad se carga una etiqueta: el contenido y el `src` de los `<script>` y el
 * `src` de los `<iframe>` (el `<noscript>` de GTM). El texto visible no cuenta: una entrada de blog que
 * menciona «GTM-XXXX» no es una etiqueta instalada. El HTML se lee como texto, sin interpretarlo ni ejecutarlo.
 */
function codeSegments(html: string): string[] {
  const trozos: string[] = [];
  for (const m of html.matchAll(SCRIPT)) {
    const src = SRC.exec(m[1] ?? "");
    const url = src?.[1] ?? src?.[2] ?? src?.[3];
    if (url) trozos.push(url);
    if (m[2]) trozos.push(m[2]);
  }
  for (const m of html.matchAll(FRAME)) {
    const src = SRC.exec(m[1] ?? "");
    const url = src?.[1] ?? src?.[2] ?? src?.[3];
    if (url) trozos.push(url);
  }
  return trozos;
}

/** Detecta los identificadores de GA4 (`G-`), GTM (`GTM-`) y el script de Clarity en el HTML de una página. */
export function detectTags(html: string): DetectedTags {
  const ga4 = new Set<string>();
  const gtm = new Set<string>();
  const clarity = new Set<string>();
  let clarityPresente = false;
  for (const trozo of codeSegments(html)) {
    for (const m of trozo.matchAll(GTM_ID)) gtm.add(m[0]);
    for (const m of trozo.matchAll(GA4_ID)) ga4.add(m[0]);
    if (CLARITY_SCRIPT.test(trozo)) clarityPresente = true;
    for (const m of trozo.matchAll(CLARITY_URL_ID)) clarity.add(m[1]!.toLowerCase());
    for (const m of trozo.matchAll(CLARITY_SNIPPET_ID)) clarity.add(m[1]!.toLowerCase());
  }
  const lista = (ids: Iterable<string>): DetectedTag => {
    const u = unicos(ids);
    return { present: u.length > 0, ids: u };
  };
  return { ga4: lista(ga4), gtm: lista(gtm), clarity: { present: clarityPresente || clarity.size > 0, ids: unicos(clarity) } };
}
