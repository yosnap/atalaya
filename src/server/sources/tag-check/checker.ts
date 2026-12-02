import { createGuardedRequester, ModuleDisabledError, ResponseTooLargeError, type ConnectorScope, type ConnectorTransport } from "../../connectors/connector";
import type { Database } from "../../db";
import { CHECKED_TAGS, type CheckedTag, type TagFinding } from "../../../shared/tag-check";
import { detectTags, type DetectedTags } from "./detect";
import { wwwVariant } from "./browser-protocol";

/** Una página mayor que esto no se trunca ni se da por «sin etiquetas»: se anota como demasiado grande. */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export const PAGE_TIMEOUT_MS = 10_000;
/** Redirecciones que se siguen dentro del mismo host antes de darlas por un bucle. */
export const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Qué etiquetas debería llevar la página según las conexiones de la web, y el `G-` enlazado si se conoce. */
export interface ExpectedTags {
  expected: Record<CheckedTag, boolean>;
  /** Identificadores `G-` de los flujos web de la propiedad de GA4 enlazada; `undefined` si no se conocen. */
  linkedGa4Ids: string[] | undefined;
}

export interface PageResult {
  url: string;
  /** Código HTTP final; `null` si no hubo respuesta o se cortó por tamaño. */
  httpStatus: number | null;
  durationMs: number | null;
  /** La web respondió: aunque sea con un tamaño excesivo o una redirección a otro host. */
  available: boolean;
  findings: TagFinding[];
  /** Lo detectado en el HTML; solo cuando la página respondió bien y se analizó. Lo usa la comprobación con navegador. */
  detected?: DetectedTags;
}

const ids = (valores: string[]) => valores.slice(0, 20);

/** Hallazgos de las etiquetas de una página con respuesta correcta. Función pura sobre lo detectado. */
export function analyzeTags(detectadas: DetectedTags, esperado: ExpectedTags): TagFinding[] {
  const hallazgos: TagFinding[] = [];
  for (const etiqueta of CHECKED_TAGS) {
    const d = detectadas[etiqueta];
    if (d.present) {
      hallazgos.push({ codigo: "etiqueta_detectada", gravedad: "info", etiqueta, ...(d.ids.length > 0 ? { datosExternos: { identificadores: ids(d.ids) } } : {}) });
    } else if (esperado.expected[etiqueta]) {
      // Con GTM presente, GA4 y Clarity pueden cargarse desde el contenedor y no verse en el HTML.
      const porGtm = etiqueta !== "gtm" && detectadas.gtm.present;
      hallazgos.push({ codigo: porGtm ? "etiqueta_no_visible_en_html" : "etiqueta_ausente", gravedad: porGtm ? "info" : "alto", etiqueta });
    }
  }
  if (esperado.expected.ga4 && detectadas.ga4.present) {
    if (!esperado.linkedGa4Ids || esperado.linkedGa4Ids.length === 0) {
      hallazgos.push({ codigo: "ga4_sin_referencia", gravedad: "info", etiqueta: "ga4" });
    } else {
      const distintos = detectadas.ga4.ids.filter((id) => !esperado.linkedGa4Ids!.includes(id));
      if (distintos.length > 0) {
        hallazgos.push({ codigo: "ga4_distinto", gravedad: "alto", etiqueta: "ga4", datosExternos: { identificadores: ids(distintos), enlazados: ids(esperado.linkedGa4Ids) } });
      }
    }
  }
  return hallazgos;
}

/**
 * Ruta o URL de una página clave a URL de la propia web. Solo HTTPS y solo el dominio de la web (con o sin
 * `www.`): el comprobador nunca pide páginas de otros sitios. Devuelve `undefined` si no vale.
 */
export function resolvePageUrl(domain: string, entrada: string): string | undefined {
  const texto = entrada.trim();
  try {
    const url = new URL(texto.startsWith("/") ? `https://${domain}${texto}` : texto);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || (host !== domain && host !== `www.${domain}`)) return undefined;
    url.hash = "";
    return url.href;
  } catch {
    return undefined;
  }
}

function codigoDeError(error: unknown): string {
  const codigo = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
  if (codigo && /^[A-Z0-9_]{2,40}$/.test(codigo)) return codigo;
  return error instanceof Error && error.name === "TimeoutError" ? "TIMEOUT" : "ERROR_DE_RED";
}

/**
 * Comprobador de etiquetas por HTML. Solo hace GET de lectura, no sigue redirecciones a otro host, acota el
 * tamaño de cada página y pasa siempre por el requester con el cerrojo del módulo `analiticas`: con el módulo
 * apagado no sale a la red. El HTML se trata como texto de fuera: solo se extraen identificadores acotados.
 */
export function createTagChecker(deps: { db: Database; transport: ConnectorTransport }) {
  const pedir = createGuardedRequester({ db: deps.db, module: "analiticas", transport: deps.transport });

  async function descargar(scope: ConnectorScope, inicial: string) {
    const host = new URL(inicial).hostname.toLowerCase();
    let url = inicial;
    let duracion = 0;
    for (let salto = 0; salto <= MAX_REDIRECTS; salto += 1) {
      const t0 = performance.now();
      const respuesta = await pedir(scope, { url, method: "GET", maxBytes: MAX_PAGE_BYTES, timeoutMs: PAGE_TIMEOUT_MS });
      duracion += performance.now() - t0;
      const destino = REDIRECT_STATUSES.has(respuesta.status) ? respuesta.headers["location"] : undefined;
      if (!destino) return { respuesta, duracion: Math.round(duracion) };
      let siguiente: URL;
      try {
        siguiente = new URL(destino, url);
      } catch {
        return { respuesta, duracion: Math.round(duracion) };
      }
      if (siguiente.protocol !== "https:" || ![host, wwwVariant(host)].includes(siguiente.hostname.toLowerCase())) {
        return { respuesta, duracion: Math.round(duracion), otroHost: siguiente.hostname.slice(0, 255) };
      }
      url = siguiente.href;
    }
    return { bucle: true as const, duracion: Math.round(duracion) };
  }

  return {
    /** Comprueba una página. Un `ModuleDisabledError` se propaga: el módulo apagado corta antes de cualquier salida. */
    async checkPage(scope: ConnectorScope, url: string, esperado: ExpectedTags): Promise<PageResult> {
      let intento: Awaited<ReturnType<typeof descargar>>;
      try {
        intento = await descargar(scope, url);
      } catch (error) {
        if (error instanceof ResponseTooLargeError) {
          return { url, httpStatus: null, durationMs: null, available: true, findings: [{ codigo: "pagina_demasiado_grande", gravedad: "aviso", datosExternos: { limite_bytes: String(MAX_PAGE_BYTES) } }] };
        }
        if (error instanceof ModuleDisabledError) throw error;
        return { url, httpStatus: null, durationMs: null, available: false, findings: [{ codigo: "sin_respuesta", gravedad: "alto", datosExternos: { error: codigoDeError(error) } }] };
      }
      if ("bucle" in intento) {
        return { url, httpStatus: null, durationMs: intento.duracion, available: false, findings: [{ codigo: "demasiadas_redirecciones", gravedad: "aviso" }] };
      }
      const { respuesta, duracion } = intento;
      if (intento.otroHost) {
        return { url, httpStatus: respuesta.status, durationMs: duracion, available: true, findings: [{ codigo: "redireccion_otro_host", gravedad: "aviso", datosExternos: { host: intento.otroHost } }] };
      }
      if (respuesta.status >= 400) {
        return { url, httpStatus: respuesta.status, durationMs: duracion, available: false, findings: [{ codigo: "respuesta_http_error", gravedad: "alto" }] };
      }
      if (respuesta.status >= 300) {
        return { url, httpStatus: respuesta.status, durationMs: duracion, available: true, findings: [{ codigo: "redireccion_sin_destino", gravedad: "aviso" }] };
      }
      const detectadas = detectTags(respuesta.body);
      return { url, httpStatus: respuesta.status, durationMs: duracion, available: true, findings: analyzeTags(detectadas, esperado), detected: detectadas };
    },
  };
}
