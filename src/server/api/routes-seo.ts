import { SEO_MODULE_OFF_WARNING, seoIssuesQuerySchema, seoKeywordBodySchema, seoKeywordsQuerySchema, seoRangeQuerySchema } from "../../shared/seo-api-schema";
import type { Site } from "../db/repositories/sites";
import { SeoAuditInProgressError } from "../db/repositories/seo";
import { estadoApagada, FeatureDisabledError } from "../seo/feature-disabled";
import { ApiError } from "../http/api-error";
import {
  cwvFreshness,
  gscRange,
  indexingView,
  latestCwv,
  latestPageSpeed,
  searchConsoleView,
  seoRange,
  seoSummary,
  serializeAudit,
  serializeIssue,
  serializeKeyword,
  ranksView,
} from "../seo/read-model";
import { competitorsView } from "../seo/competitors-view";
import { geoView } from "../seo/geo-view";
import { cwvPagesView, uptimeView } from "../uptime/read-model";
import { isUuid, parse, queryOf, readJsonBody, requireSite } from "./route-kit";
import type { ApiRoute, RouteContext } from "./routes";

/**
 * Rutas del módulo SEO. Las lecturas con el módulo apagado responden vacío con aviso y no leen nada; las
 * escrituras se rechazan con 409. Escribir aquí solo toca Atalaya (palabras clave y solicitudes de auditoría):
 * nada borra ni cambia una plataforma externa. Lo que viene de fuera sale bajo `datosExternos`.
 */

const siteOf = (c: RouteContext): Promise<Site> => requireSite(c.params.id, (id) => c.data.sites.get(id));
const isActive = (c: RouteContext, web: Site) => c.data.modules.isActive("seo", web.id);

function readRoute(path: string, summary: string, vacio: unknown, leer: (c: RouteContext, web: Site) => Promise<Record<string, unknown>>): ApiRoute {
  return {
    method: "GET",
    path,
    scope: "lectura",
    module: "seo",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await isActive(c, web))) return { status: 200, body: { data: vacio, moduleActive: false, warning: SEO_MODULE_OFF_WARNING } };
      return { status: 200, body: { ...(await leer(c, web)), moduleActive: true } };
    },
  };
}

function writeRoute(method: "POST" | "PUT", path: string, summary: string, status: number, escribir: (c: RouteContext, web: Site) => Promise<unknown>): ApiRoute {
  return {
    method,
    path,
    scope: "escritura:seo",
    module: "seo",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await isActive(c, web))) throw new ApiError(409, "modulo_apagado", SEO_MODULE_OFF_WARNING);
      return { status, body: { data: await escribir(c, web) } };
    },
  };
}

export const SEO_ROUTES: readonly ApiRoute[] = [
  readRoute("/sites/:id/seo/summary", "Resumen SEO de una web: problemas abiertos, posiciones, auditoría, Core Web Vitals y Search Console.", null, async (c, web) => ({
    data: await seoSummary(c.data, web.id),
  })),
  readRoute("/sites/:id/seo/keywords", "Palabras clave seguidas de una web (por defecto, las activas).", [], async (c, web) => {
    const { inactive } = parse(seoKeywordsQuerySchema, queryOf(c.url));
    const todas = await c.data.seo.listKeywords(web.id);
    return { data: todas.filter((k) => inactive || k.active).map(serializeKeyword) };
  }),
  writeRoute("POST", "/sites/:id/seo/keywords", "Añade palabras clave (una por línea); responde el resultado de cada línea.", 201, async (c, web) => {
    const { keyword } = parse(seoKeywordBodySchema, await readJsonBody(c));
    return { lines: await c.data.seoKeywords.addMany(web.id, keyword) };
  }),
  writeRoute("PUT", "/sites/:id/seo/keywords/:keywordId", "Desactiva una palabra clave: deja de leerse y conserva su historial.", 200, async (c, web) => {
    const id = c.params.keywordId;
    const existe = isUuid(id) && (await c.data.seo.listKeywords(web.id)).some((k) => k.id === id);
    if (!existe || !id) throw new ApiError(404, "no_encontrado", "La palabra clave no existe en esta web.");
    await c.data.seo.deactivateKeyword(id);
    return { id, active: false };
  }),
  readRoute("/sites/:id/seo/ranks", "Posiciones diarias de las palabras clave en un rango (28 días por defecto, 16 meses como máximo). `truncated` avisa si se recortaron filas.", [], async (c, web) => {
    const ahora = new Date();
    const rango = seoRange(parse(seoRangeQuerySchema, queryOf(c.url)), ahora);
    const { rows, truncated, freshness } = await ranksView(c.data, web.id, rango, ahora);
    return { data: rows, range: rango, truncated, freshness };
  }),
  readRoute("/sites/:id/seo/audits", "Auditorías de una web, las más recientes primero.", [], async (c, web) => ({
    data: (await c.data.seo.listAudits(web.id)).map(serializeAudit),
    ...(await estadoApagada(c.data, web.id, "auditoria")),
  })),
  writeRoute("POST", "/sites/:id/seo/audits", "Solicita una auditoría con los ajustes vigentes; solo una en curso por web.", 202, async (c, web) => {
    try {
      return serializeAudit(await c.data.seo.requestAudit(web.id, null));
    } catch (error) {
      if (error instanceof SeoAuditInProgressError) throw new ApiError(409, "auditoria_en_curso", error.message);
      if (error instanceof FeatureDisabledError) throw new ApiError(409, "funcion_apagada", "La auditoría está apagada para esta web. Enciéndela en Consumo.");
      throw error;
    }
  }),
  readRoute("/sites/:id/seo/issues", "Problemas de SEO de una web, paginados (por defecto, todos los estados).", [], async (c, web) => {
    const q = parse(seoIssuesQuerySchema, queryOf(c.url));
    const pagina = await c.data.seoIssues.list(web.id, q);
    return { data: pagina.items.map(serializeIssue), nextCursor: pagina.nextCursor };
  }),
  readRoute("/sites/:id/seo/search-console", "Clics e impresiones de Search Console con las mejores consultas y páginas.", null, async (c, web) => {
    const ahora = new Date();
    const rango = gscRange(parse(seoRangeQuerySchema, queryOf(c.url)), ahora);
    return { data: await searchConsoleView(c.data, web.id, rango, ahora), range: rango };
  }),
  readRoute("/sites/:id/seo/core-web-vitals", "Core Web Vitals del origen (CrUX) y medidas de laboratorio de PageSpeed.", { field: [], lab: [] }, async (c, web) => {
    const ahora = new Date();
    const field = await latestCwv(c.data, web.id, ahora);
    return { data: { field, lab: await latestPageSpeed(c.data, web.id, ahora), freshness: await cwvFreshness(c.data, web.id, field, ahora) } };
  }),
  readRoute("/sites/:id/seo/uptime", "Estado de disponibilidad (24 h) e incidentes abiertos y recientes de la web.", null, async (c, web) => ({
    data: await uptimeView(c.data, web.id, new Date()),
  })),
  readRoute("/sites/:id/seo/core-web-vitals/paginas", "Última lectura de Core Web Vitals de cada página vigilada.", [], async (c, web) => ({
    data: await cwvPagesView(c.data, web.id),
  })),
  readRoute("/sites/:id/seo/indexacion", "Sitemaps enviados y estado de indexación de las URL con problemas.", { sitemaps: [], inspections: [] }, async (c, web) => ({
    data: await indexingView(c.data, web.id, new Date()),
  })),
  readRoute("/sites/:id/seo/competitors", "Competidores activos de una web con sus oportunidades (palabras que ellos posicionan y la web no sigue) y ventajas. Solo lee la última lectura semanal guardada; no hace peticiones ni gasta presupuesto. Palabras y dominios de competidores son datos externos.", { competidores: [], oportunidades: [], ventajas: [] }, async (c, web) => ({
    data: await competitorsView(c.data, web.id),
    ...(await estadoApagada(c.data, web.id, "competidores")),
  })),
  readRoute("/sites/:id/seo/visibilidad-ia", "Preguntas, modelos y resultados semanales de visibilidad de la web en respuestas de IA (parámetro opcional semana=AAAA-MM-DD). Solo lee lo guardado; no pregunta a ningún modelo ni gasta presupuesto. Las respuestas son datos externos.", { preguntas: [], modelos: [], resultados: [] }, async (c, web) => ({
    data: await geoView(c.data, web.id, queryOf(c.url).semana, new Date()),
    ...(await estadoApagada(c.data, web.id, "geo")),
  })),
  readRoute("/sites/:id/seo/plans", "Planes SEO guardados del asesor, el más reciente primero, con su texto congelado.", [], async (c, web) => ({
    data: (await c.data.advisor.listPlans(web.id, 20)).map((p) => ({ id: p.id, threadId: p.threadId, content: p.content, createdAt: p.createdAt.toISOString() })),
  })),
  readRoute("/sites/:id/seo/advisor/threads", "Conversaciones del asesor con IA de una web, la más reciente primero.", [], async (c, web) => ({
    data: (await c.data.advisor.listThreads(web.id, { limit: 50 })).map((h) => ({ id: h.id, kind: h.kind, title: h.title, messages: h.messages, updatedAt: h.updatedAt.toISOString() })),
  })),
  readRoute("/sites/:id/seo/advisor/threads/:threadId", "Mensajes de una conversación del asesor, del más antiguo al más reciente.", [], async (c, web) => {
    const hilo = await c.data.advisor.getThread(c.params.threadId ?? "");
    if (!hilo || hilo.siteId !== web.id) throw new ApiError(404, "no_encontrada", "La conversación no existe en esta web.");
    return { data: { id: hilo.id, kind: hilo.kind, title: hilo.title, messages: (await c.data.advisor.listMessages(hilo.id)).map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt.toISOString() })) } };
  }),
];
