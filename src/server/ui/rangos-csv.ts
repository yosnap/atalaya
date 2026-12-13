import { z } from "zod";
import { filtrarYOrdenarRangos, DISPOSITIVOS_RANGOS } from "../../shared/rangos-ui";
import { CSV_CABECERAS, csvEnStreaming, numero, texto, type CeldaCsv } from "../http/csv";
import { CSV_EXPORT_USER_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { getLogger } from "../logger";
import { ranksView, seoRange } from "../seo/read-model";
import { construirFilasRangos } from "../seo/ranks-view";
import { datosDelEspacio, getAsesorStreamRuntime } from "./asesor-stream-runtime";
import { cargarAlcance, exigirWeb, resolveSesion } from "./session";
import { mapUiError } from "./ui-errors";

const entrada = z.object({
  siteId: z.uuid(),
  dispositivo: z.enum(DISPOSITIVOS_RANGOS).catch("escritorio").default("escritorio"),
  q: z.string().max(100).optional(),
});

const responder = (status: number, code: string, message: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code, message } }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

/** Ventana de lectura para el cambio y la tendencia: corta para que la consulta no llegue al tope de filas. */
export const CSV_VENTANA_DIAS = 14;
const AVISO_RECORTE = "Aviso: la lectura se ha recortado y algunos cambios pueden estar incompletos.";

const CABECERA = ["Palabra clave", "Dispositivo", "Mercado", "Posición", "Cambio (puestos)", "Tipo de cambio", "Rasgos de la SERP", "Vista general de IA", "URL que posiciona", "URL anterior", "Último análisis"];

/**
 * Exportación CSV de las palabras clave de un dispositivo (`GET /api/seo/palabras-clave/csv`). Solo lee: nunca
 * dispara gasto. Mismo origen, sesión de gestor, módulo SEO encendido y límite por persona.
 */
export async function handleRangosCsv(request: Request, deps: { limiter?: RateLimiter } = {}): Promise<Response> {
  const logger = getLogger();
  const url = new URL(request.url);
  if (request.method !== "GET") return responder(405, "metodo_no_permitido", "Esta ruta solo admite GET.", { allow: "GET" });

  const origen = request.headers.get("origin");
  if (origen) {
    let host: string;
    try {
      host = new URL(origen).host;
    } catch {
      host = "";
    }
    if (host !== url.host) return responder(403, "origen_no_permitido", "La petición no viene de esta aplicación.");
  }

  const sesion = await resolveSesion(request.headers);
  if (!sesion) return responder(401, "sesion_caducada", "Tu sesión ha caducado. Identifícate de nuevo para continuar.");

  const valida = entrada.safeParse({ siteId: url.searchParams.get("siteId"), dispositivo: url.searchParams.get("dispositivo") ?? undefined, q: url.searchParams.get("q") ?? undefined });
  if (!valida.success) {
    logger.warn({ evento: "rangos.csv.validacion", usuario: sesion.userId }, "Exportación de palabras clave con parámetros inválidos");
    return responder(400, "validacion", "Falta la web o el dispositivo no es válido.");
  }
  const { siteId, dispositivo, q } = valida.data;

  const limiter = deps.limiter ?? getAsesorStreamRuntime().limiter;
  const decision = await limiter.consume(`rangos-csv:usuario:${sesion.userId}`, CSV_EXPORT_USER_LIMITS);
  if (!decision.ok) return responder(429, "demasiadas_peticiones", "Demasiadas exportaciones seguidas. Espera un minuto.", { "retry-after": String(decision.retryAfterSeconds) });

  try {
    const data = datosDelEspacio(sesion.workspaceId);
    const alcance = await cargarAlcance({ ...sesion, data });
    // Las palabras clave son del panel de gestión: un colaborador con permisos acotados no las exporta.
    if (alcance.permisosPorWeb) return responder(403, "sin_permiso", "No tienes permiso para exportar las palabras clave.");
    const web = await exigirWeb(alcance, siteId);
    if (!(await data.modules.isActive("seo", web.id))) return responder(403, "modulo_apagado", "El módulo SEO está apagado para esta web.");

    const ahora = new Date();
    const vista = await ranksView(data, siteId, seoRange({}, ahora, CSV_VENTANA_DIAS), ahora);
    const activas = (await data.seo.listKeywords(siteId)).filter((k) => k.active);
    const filas = filtrarYOrdenarRangos(
      construirFilasRangos(activas, vista.rows.map((r) => ({ keywordId: r.keywordId, date: r.date, position: r.position, url: r.datosExternos.url, serpFeatures: r.serpFeatures }))),
      { dispositivo, q, orden: "palabra", sentido: "asc" },
    );
    if (vista.truncated) logger.warn({ evento: "rangos.csv.lectura_recortada", siteId, usuario: sesion.userId, dias: CSV_VENTANA_DIAS }, "La lectura de posiciones para el CSV llegó al tope de filas");
    logger.info({ evento: "rangos.csv.exportado", siteId, usuario: sesion.userId, filas: filas.length }, "Palabras clave exportadas a CSV");
    const avisoRecorte: CeldaCsv[][] = vista.truncated ? [[texto(AVISO_RECORTE), ...CABECERA.slice(1).map(() => texto(""))]] : [];
    const cuerpo = csvEnStreaming(
      CABECERA,
      [...filas.map((f) => [
        texto(f.keyword),
        texto(f.device === "movil" ? "Móvil" : "Escritorio"),
        texto(f.mercado),
        numero(f.posicion),
        numero(f.cambio.delta),
        texto(f.cambio.tipo),
        texto(f.rasgos.join(", ")),
        texto(f.tieneAio ? "Sí" : "No"),
        texto(f.url),
        texto(f.urlAnterior),
        texto(f.ultimoAnalizado),
      ]), ...avisoRecorte],
      { onRecortado: () => logger.warn({ evento: "rangos.csv.recortado", siteId }, "La exportación se ha recortado al tope de filas") },
    );
    return new Response(cuerpo, { status: 200, headers: { ...CSV_CABECERAS, "content-disposition": `attachment; filename="palabras-clave-${dispositivo}.csv"` } });
  } catch (error) {
    const { error: mapeado, nivel } = mapUiError(error);
    logger[nivel]({ evento: "rangos.csv.fallo", siteId, usuario: sesion.userId, codigo: mapeado.code }, "La exportación de palabras clave ha fallado");
    return responder(mapeado.code === "sesion_caducada" ? 401 : mapeado.code === "no_encontrada" ? 404 : 500, mapeado.code, mapeado.code === "no_encontrada" ? "No se ha encontrado la web." : "No se ha podido generar el CSV. Inténtalo de nuevo en un momento.");
  }
}
