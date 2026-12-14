import { z } from "zod";
import { ORDENES_ENLACES, ORDENES_IMAGENES, ORDENES_PAGINAS, SENTIDOS } from "../../shared/rastreador-filtros";
import type { FilaEnlaceUi, FilaImagenUi } from "../../shared/rastreador-destinos";
import type { CursorDestinos } from "../db/repositories/seo-crawler-destinos";
import { CSV_CABECERAS, CSV_FILAS_MAX, csvEnStreamingAsync, numero, texto, type CeldaCsv } from "../http/csv";
import { CSV_EXPORT_USER_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { filtroValido, type CursorPaginas, type FilaPaginaRastreo } from "../db/repositories/seo-crawler";
import { getLogger } from "../logger";
import { datosDelEspacio, getAsesorStreamRuntime } from "./asesor-stream-runtime";
import { cargarAlcance, exigirWeb, resolveSesion } from "./session";
import { registrarParametrosCorregidos } from "./rastreador-parametros";
import { mapUiError } from "./ui-errors";

const entrada = z.object({
  siteId: z.uuid(),
  filtro: z.string().max(60).catch("todas").default("todas"),
  q: z.string().trim().max(200).catch("").default(""),
  pantalla: z.enum(["paginas", "enlaces", "imagenes"]).default("paginas"),
  orden: z.string().max(20).default(""),
  sentido: z.enum(SENTIDOS).catch("asc").default("asc"),
  rastreo: z.uuid().optional().catch(undefined),
});

const responder = (status: number, code: string, message: string, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code, message } }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

const CABECERA = ["URL", "URL final", "Código", "Respuesta (ms)", "Palabras", "Profundidad", "Título", "Descripción", "H1", "Enlaces entrantes", "Enlaces internos salientes", "Enlaces externos salientes", "Canonical", "URL canonical", "Tamaño (bytes)", "Indexable", "Motivo no indexable"];
const CABECERA_ENLACES = ["Destino", "Tipo", "Ámbito", "Esquema", "Código", "Roto", "Usos", "Usos nofollow", "Usos con ancla vacía"];
const CABECERA_IMAGENES = ["Imagen", "Ámbito", "Formato", "Código", "Rota", "Usos", "Usos sin alt", "Tamaño (bytes)", "Ancho", "Alto"];
const LOTE = 500;

export const filaCsvEnlace = (f: FilaEnlaceUi): CeldaCsv[] => [
  texto(f.url), texto(f.tipo), texto(f.ambito), texto(f.esquema), numero(f.statusCode), texto(f.roto ? "Sí" : "No"), numero(f.usos), numero(f.usosNofollow), numero(f.usosAnclaVacia),
];
export const filaCsvImagen = (f: FilaImagenUi): CeldaCsv[] => [
  texto(f.url), texto(f.ambito), texto(f.formato), numero(f.statusCode), texto(f.roto ? "Sí" : "No"), numero(f.usos), numero(f.usosSinAlt), numero(f.sizeBytes), numero(f.width), numero(f.height),
];

interface Origen {
  cabecera: string[];
  fichero: string;
  contar: (siteId: string, auditId: string) => Promise<number>;
  lote: (siteId: string, auditId: string, despues: unknown, limite: number) => Promise<{ filas: CeldaCsv[][]; siguiente: unknown; n: number }>;
}

export const filaCsvPagina = (f: FilaPaginaRastreo): CeldaCsv[] => [
  texto(f.url), texto(f.finalUrl), numero(f.statusCode), numero(f.responseMs), numero(f.words), numero(f.clickDepth), texto(f.title), texto(f.description),
  numero(f.h1Count), numero(f.inboundLinks), numero(f.internalLinksOut), numero(f.externalLinksOut), texto(f.canonicalState), texto(f.canonicalUrl), numero(f.sizeBytes),
  texto(f.indexable === null ? "Desconocido" : f.indexable ? "Sí" : "No"), texto(f.nonIndexableReason),
];

const ORDEN_DEFECTO = { paginas: "posicion", enlaces: "url", imagenes: "url" } as const;
const ORDENES_CSV = { paginas: ORDENES_PAGINAS, enlaces: ORDENES_ENLACES, imagenes: ORDENES_IMAGENES } as const;
/** El orden pedido si es de la lista cerrada de la pantalla; si no, el de por defecto. */
const ordenCsv = (pantalla: "paginas" | "enlaces" | "imagenes", orden: string): string => ((ORDENES_CSV[pantalla] as readonly string[]).includes(orden) ? orden : ORDEN_DEFECTO[pantalla]);

type Datos = ReturnType<typeof datosDelEspacio>;
function origenCsv(data: Datos, pantalla: "paginas" | "enlaces" | "imagenes", c: { filtro: string; q: string; sentido: "asc" | "desc"; orden: string }): Origen {
  if (pantalla === "paginas") {
    const orden = z.enum(ORDENES_PAGINAS).catch("posicion").parse(c.orden);
    const consulta = { filtro: c.filtro, q: c.q, orden, sentido: c.sentido, pagina: 1 };
    return {
      cabecera: CABECERA,
      fichero: "rastreador-paginas.csv",
      contar: (s, a) => data.crawler.contarPaginas(s, a, consulta),
      lote: async (s, a, d, l) => {
        const r = await data.crawler.lotePaginas(s, a, consulta, d as CursorPaginas | null, l);
        return { filas: r.filas.map(filaCsvPagina), siguiente: r.siguiente, n: r.filas.length };
      },
    };
  }
  const base = { filtro: c.filtro, q: c.q, sentido: c.sentido, pagina: 1 };
  if (pantalla === "enlaces") {
    const consulta = { ...base, orden: z.enum(ORDENES_ENLACES).catch("url").parse(c.orden) };
    return {
      cabecera: CABECERA_ENLACES,
      fichero: "rastreador-enlaces.csv",
      contar: (s, a) => data.crawler.destinos.enlaces.contar(s, a, consulta),
      lote: async (s, a, d, l) => {
        const r = await data.crawler.destinos.enlaces.lote(s, a, consulta, d as CursorDestinos | null, l);
        return { filas: r.filas.map(filaCsvEnlace), siguiente: r.siguiente, n: r.filas.length };
      },
    };
  }
  const consulta = { ...base, orden: z.enum(ORDENES_IMAGENES).catch("url").parse(c.orden) };
  return {
    cabecera: CABECERA_IMAGENES,
    fichero: "rastreador-imagenes.csv",
    contar: (s, a) => data.crawler.destinos.imagenes.contar(s, a, consulta),
    lote: async (s, a, d, l) => {
      const r = await data.crawler.destinos.imagenes.lote(s, a, consulta, d as CursorDestinos | null, l);
      return { filas: r.filas.map(filaCsvImagen), siguiente: r.siguiente, n: r.filas.length };
    },
  };
}

/**
 * Exportación CSV de las páginas del último rastreo con el filtro y la búsqueda de la pantalla (`GET /api/exportar-rastreador`).
 * Solo lee y no dispara gasto: mismo origen, sesión, módulo SEO encendido y límite por persona; lee por lotes con paginación
 * por claves sobre una auditoría fija, falla si faltan filas y se corta en el tope de filas del exportador.
 */
export async function handleRastreadorCsv(request: Request, deps: { limiter?: RateLimiter } = {}): Promise<Response> {
  const logger = getLogger();
  const url = new URL(request.url);
  if (request.method !== "GET") return responder(405, "metodo_no_permitido", "Esta ruta solo admite GET.", { allow: "GET" });

  // Se exige procedencia propia: `Origin` igual al host de la aplicación o `Sec-Fetch-Site: same-origin`. Una navegación entre
  // sitios con la cookie del usuario no puede forzar la descarga ni gastar su límite.
  const origen = request.headers.get("origin");
  let hostOrigen: string;
  try {
    hostOrigen = origen ? new URL(origen).host : "";
  } catch {
    hostOrigen = "";
  }
  const propia = origen ? hostOrigen === url.host : request.headers.get("sec-fetch-site") === "same-origin";
  if (!propia) return responder(403, "origen_no_permitido", "La petición no viene de esta aplicación.");

  const sesion = await resolveSesion(request.headers);
  if (!sesion) return responder(401, "sesion_caducada", "Tu sesión ha caducado. Identifícate de nuevo para continuar.");

  const p = url.searchParams;
  const valida = entrada.safeParse({ siteId: p.get("siteId"), filtro: p.get("filtro") ?? undefined, q: p.get("q") ?? undefined, pantalla: p.get("pantalla") ?? undefined, orden: p.get("orden") ?? undefined, sentido: p.get("sentido") ?? undefined, rastreo: p.get("rastreo") ?? undefined });
  if (!valida.success) {
    const campos = [...new Set(valida.error.issues.map((i) => String(i.path[0] ?? "")))];
    logger.warn({ evento: "rastreador.csv.validacion", usuario: sesion.userId, campos, pantalla: (p.get("pantalla") ?? "").slice(0, 40) }, "Exportación del rastreador con parámetros inválidos");
    return responder(400, "validacion", campos.includes("pantalla") ? "La pantalla pedida no existe: usa páginas, enlaces o imágenes." : "Falta la web o el identificador no es válido.");
  }
  const { siteId, q, sentido, pantalla } = valida.data;
  const filtro = filtroValido(pantalla, valida.data.filtro);
  registrarParametrosCorregidos("rastreador.csv", { filtro: p.get("filtro"), orden: p.get("orden"), sentido: p.get("sentido") }, { filtro, orden: ordenCsv(pantalla, valida.data.orden), sentido }, { siteId, usuario: sesion.userId, pantalla });

  const limiter = deps.limiter ?? getAsesorStreamRuntime().limiter;
  const decision = await limiter.consume(`rastreador-csv:usuario:${sesion.userId}`, CSV_EXPORT_USER_LIMITS);
  if (!decision.ok) return responder(429, "demasiadas_peticiones", "Demasiadas exportaciones seguidas. Espera un minuto.", { "retry-after": String(decision.retryAfterSeconds) });

  try {
    const data = datosDelEspacio(sesion.workspaceId);
    const alcance = await cargarAlcance({ ...sesion, data });
    if (alcance.permisosPorWeb) return responder(403, "sin_permiso", "No tienes permiso para exportar el rastreo.");
    const web = await exigirWeb(alcance, siteId);
    if (!(await data.modules.isActive("seo", web.id))) return responder(403, "modulo_apagado", "El módulo SEO está apagado para esta web.");
    const auditoria = await data.crawler.ultimaAuditoria(siteId, valida.data.rastreo);
    if (!auditoria) return responder(404, "sin_rastreo", "Esta web todavía no tiene un rastreo con detalle.");
    const auditId = String(auditoria.id);

    const origen = origenCsv(data, pantalla, { filtro, q, sentido, orden: valida.data.orden });
    const esperadas = Math.min(await origen.contar(siteId, auditId), CSV_FILAS_MAX);
    if (esperadas === 0) return responder(404, "sin_filas", "No hay filas que cumplan el filtro en el último rastreo.");

    // Un flujo que acaba con menos filas de las contadas (por ejemplo, porque un rastreo nuevo podó la auditoría) falla en lugar de entregar un CSV truncado.
    async function* lotes(): AsyncGenerator<CeldaCsv[]> {
      let cursor: unknown = null;
      let emitidas = 0;
      while (emitidas < CSV_FILAS_MAX + 1) {
        const { filas, siguiente, n } = await origen.lote(siteId, auditId, cursor, LOTE);
        for (const f of filas) {
          emitidas += 1;
          yield f;
        }
        cursor = siguiente;
        if (n < LOTE) break;
      }
      if (emitidas < esperadas) throw new Error(`Exportación del rastreo incompleta: ${emitidas} de ${esperadas} filas`);
    }
    logger.info({ evento: "rastreador.csv.exportado", siteId, usuario: sesion.userId, filtro }, "Rastreo exportado a CSV");
    const cuerpo = csvEnStreamingAsync(origen.cabecera, lotes(), {
      onRecortado: () => logger.warn({ evento: "rastreador.csv.recortado", siteId }, "La exportación del rastreo se ha recortado al tope de filas"),
      onError: (error) => logger.error({ evento: "rastreador.csv.fallo_en_flujo", siteId, usuario: sesion.userId, err: error instanceof Error ? error : { tipo: typeof error } }, "La exportación del rastreo se ha interrumpido"),
    });
    return new Response(cuerpo, { status: 200, headers: { ...CSV_CABECERAS, "content-disposition": `attachment; filename="${origen.fichero}"` } });
  } catch (error) {
    const { error: mapeado, nivel } = mapUiError(error);
    logger[nivel]({ evento: "rastreador.csv.fallo", siteId, usuario: sesion.userId, codigo: mapeado.code }, "La exportación del rastreo ha fallado");
    return responder(mapeado.code === "sesion_caducada" ? 401 : mapeado.code === "no_encontrada" ? 404 : 500, mapeado.code, mapeado.code === "no_encontrada" ? "No se ha encontrado la web." : "No se ha podido generar el CSV. Inténtalo de nuevo en un momento.");
  }
}
