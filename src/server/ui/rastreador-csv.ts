import { z } from "zod";
import { ORDENES_PAGINAS, SENTIDOS } from "../../shared/rastreador-filtros";
import { CSV_CABECERAS, CSV_FILAS_MAX, csvEnStreamingAsync, numero, texto, type CeldaCsv } from "../http/csv";
import { CSV_EXPORT_USER_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { filtroValido, type FilaPaginaRastreo } from "../db/repositories/seo-crawler";
import { getLogger } from "../logger";
import { datosDelEspacio, getAsesorStreamRuntime } from "./asesor-stream-runtime";
import { cargarAlcance, exigirWeb, resolveSesion } from "./session";
import { mapUiError } from "./ui-errors";

const entrada = z.object({
  siteId: z.uuid(),
  filtro: z.string().max(60).catch("todas").default("todas"),
  q: z.string().trim().max(200).catch("").default(""),
  orden: z.enum(ORDENES_PAGINAS).catch("posicion").default("posicion"),
  sentido: z.enum(SENTIDOS).catch("asc").default("asc"),
});

const responder = (status: number, code: string, message: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code, message } }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

const CABECERA = ["URL", "URL final", "Código", "Respuesta (ms)", "Palabras", "Profundidad", "Título", "Descripción", "H1", "Enlaces entrantes", "Enlaces internos salientes", "Enlaces externos salientes", "Canonical", "URL canonical", "Tamaño (bytes)"];
const LOTE = 500;

export const filaCsvPagina = (f: FilaPaginaRastreo): CeldaCsv[] => [
  texto(f.url), texto(f.finalUrl), numero(f.statusCode), numero(f.responseMs), numero(f.words), numero(f.clickDepth), texto(f.title), texto(f.description),
  numero(f.h1Count), numero(f.inboundLinks), numero(f.internalLinksOut), numero(f.externalLinksOut), texto(f.canonicalState), texto(f.canonicalUrl), numero(f.sizeBytes),
];

/**
 * Exportación CSV de las páginas del último rastreo con el filtro y la búsqueda de la pantalla (`GET /api/exportar-rastreador`).
 * Solo lee y no dispara gasto: mismo origen, sesión, módulo SEO encendido y límite por persona; lee por lotes sobre una
 * auditoría fija y se corta en el tope de filas del exportador.
 */
export async function handleRastreadorCsv(request: Request, deps: { limiter?: RateLimiter } = {}): Promise<Response> {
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

  const p = url.searchParams;
  const valida = entrada.safeParse({ siteId: p.get("siteId"), filtro: p.get("filtro") ?? undefined, q: p.get("q") ?? undefined, orden: p.get("orden") ?? undefined, sentido: p.get("sentido") ?? undefined });
  if (!valida.success) {
    logger.warn({ evento: "rastreador.csv.validacion", usuario: sesion.userId }, "Exportación del rastreador con parámetros inválidos");
    return responder(400, "validacion", "Falta la web o el identificador no es válido.");
  }
  const { siteId, q, orden, sentido } = valida.data;
  const filtro = filtroValido("paginas", valida.data.filtro);

  const limiter = deps.limiter ?? getAsesorStreamRuntime().limiter;
  const decision = await limiter.consume(`rastreador-csv:usuario:${sesion.userId}`, CSV_EXPORT_USER_LIMITS);
  if (!decision.ok) return responder(429, "demasiadas_peticiones", "Demasiadas exportaciones seguidas. Espera un minuto.", { "retry-after": String(decision.retryAfterSeconds) });

  try {
    const data = datosDelEspacio(sesion.workspaceId);
    const alcance = await cargarAlcance({ ...sesion, data });
    if (alcance.permisosPorWeb) return responder(403, "sin_permiso", "No tienes permiso para exportar el rastreo.");
    const web = await exigirWeb(alcance, siteId);
    if (!(await data.modules.isActive("seo", web.id))) return responder(403, "modulo_apagado", "El módulo SEO está apagado para esta web.");
    const auditoria = await data.crawler.ultimaAuditoria(siteId);
    if (!auditoria) return responder(404, "sin_rastreo", "Esta web todavía no tiene un rastreo con detalle.");
    const auditId = String(auditoria.id);

    async function* lotes(): AsyncGenerator<CeldaCsv[]> {
      for (let desde = 0; desde < CSV_FILAS_MAX + 1; desde += LOTE) {
        const filas = await data.crawler.lotePaginas(siteId, auditId, { filtro, q, orden, sentido, pagina: 1 }, desde, LOTE);
        for (const f of filas) yield filaCsvPagina(f);
        if (filas.length < LOTE) return;
      }
    }
    logger.info({ evento: "rastreador.csv.exportado", siteId, usuario: sesion.userId, filtro }, "Rastreo exportado a CSV");
    const cuerpo = csvEnStreamingAsync(CABECERA, lotes(), {
      onRecortado: () => logger.warn({ evento: "rastreador.csv.recortado", siteId }, "La exportación del rastreo se ha recortado al tope de filas"),
      onError: (error) => logger.error({ evento: "rastreador.csv.fallo_en_flujo", siteId, usuario: sesion.userId, err: error instanceof Error ? error : { tipo: typeof error } }, "La exportación del rastreo se ha interrumpido"),
    });
    return new Response(cuerpo, { status: 200, headers: { ...CSV_CABECERAS, "content-disposition": 'attachment; filename="rastreador-paginas.csv"' } });
  } catch (error) {
    const { error: mapeado, nivel } = mapUiError(error);
    logger[nivel]({ evento: "rastreador.csv.fallo", siteId, usuario: sesion.userId, codigo: mapeado.code }, "La exportación del rastreo ha fallado");
    return responder(mapeado.code === "sesion_caducada" ? 401 : mapeado.code === "no_encontrada" ? 404 : 500, mapeado.code, mapeado.code === "no_encontrada" ? "No se ha encontrado la web." : "No se ha podido generar el CSV. Inténtalo de nuevo en un momento.");
  }
}
