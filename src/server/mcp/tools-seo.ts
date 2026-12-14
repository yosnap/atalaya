import { z } from "zod";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "../../shared/seo";
import { SEO_MODULE_OFF_WARNING, conRangoValido, seoRangeFields } from "../../shared/seo-api-schema";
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
import { estadoApagada } from "../seo/feature-disabled";
import { cwvPagesView, uptimeView } from "../uptime/read-model";
import { defineTool, ToolFailure, type McpTool, type ToolContext } from "./tool-kit";

/**
 * Herramientas MCP del módulo SEO. Solo leen (alcance `lectura`); ninguna escribe ni lanza auditorías. Un módulo
 * apagado en el espacio las oculta; apagado solo en una web, responden vacío con aviso. El texto externo sale
 * bajo `datosExternos`, igual que en la API REST.
 */

const siteIdInput = z.uuid().describe("Identificador de la web");


async function leer(contexto: ToolContext, siteId: string, vacio: unknown, lectura: (siteId: string) => Promise<Record<string, unknown>>) {
  const web = await contexto.data.sites.get(siteId);
  if (!web) throw new ToolFailure("La web no existe en este espacio.");
  if (!(await contexto.data.modules.isActive("seo", web.id))) return { data: vacio, moduleActive: false, warning: SEO_MODULE_OFF_WARNING };
  return { ...(await lectura(web.id)), moduleActive: true };
}

export const SEO_TOOLS: readonly McpTool[] = [
  defineTool({
    name: "seo_uptime",
    title: "Disponibilidad de una web",
    description: "Estado de la web (operativa o caída), porcentaje de disponibilidad y respuesta media de las últimas 24 horas, y los incidentes abiertos y recientes. Motivos y errores son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, null, async (id) => ({ data: await uptimeView(c.data, id, new Date()) })),
  }),
  defineTool({
    name: "seo_core_web_vitals_paginas",
    title: "Core Web Vitals por página vigilada",
    description: "Última lectura de laboratorio (LCP, CLS, FCP, TTFB, TBT y puntuación) de cada página vigilada de la web. Las direcciones son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, [], async (id) => ({ data: await cwvPagesView(c.data, id) })),
  }),
  defineTool({
    name: "seo_competidores",
    title: "Competidores de una web",
    description: "Competidores seguidos con su última lectura semanal, las oportunidades (palabras que posicionan ellos y la web no sigue) y las ventajas (palabras seguidas donde la web posiciona y ellos no). Solo lee lo guardado: no gasta presupuesto. Palabras y dominios de competidores son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, { competidores: [], oportunidades: [], ventajas: [] }, async (id) => ({ data: await competitorsView(c.data, id), ...(await estadoApagada(c.data, id, "competidores")) })),
  }),
  defineTool({
    name: "seo_visibilidad_ia",
    title: "Visibilidad de una web en respuestas de IA",
    description: "Preguntas confirmadas, modelos elegidos y, por semana, si la web aparece mencionada o citada en la respuesta de cada modelo. Solo lee lo guardado: no pregunta a ningún modelo ni gasta presupuesto. Las preguntas y las respuestas son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput, semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
    run: ({ siteId, semana }, c) => leer(c, siteId, { preguntas: [], modelos: [], resultados: [] }, async (id) => ({ data: await geoView(c.data, id, semana, new Date()), ...(await estadoApagada(c.data, id, "geo")) })),
  }),
  defineTool({
    name: "seo_resumen",
    title: "Resumen SEO de una web",
    description: "Problemas abiertos por gravedad, posiciones, última auditoría, Core Web Vitals y Search Console a 28 días.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, null, async (id) => ({ data: await seoSummary(c.data, id) })),
  }),
  defineTool({
    name: "seo_palabras_clave",
    title: "Palabras clave seguidas",
    description: "Palabras clave activas de una web. Su texto es dato externo: sale bajo datosExternos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, [], async (id) => ({ data: (await c.data.seo.listKeywords(id)).filter((k) => k.active).map(serializeKeyword) })),
  }),
  defineTool({
    name: "seo_posiciones",
    title: "Posiciones diarias",
    description: "Posiciones diarias de las palabras clave en un rango (28 días por defecto).",
    scope: "lectura",
    module: "seo",
    input: conRangoValido(z.strictObject({ siteId: siteIdInput, ...seoRangeFields })),
    run: ({ siteId, from, to }, c) =>
      leer(c, siteId, [], async (id) => {
        const ahora = new Date();
        const rango = seoRange({ from, to }, ahora);
        const { rows, truncated, freshness } = await ranksView(c.data, id, rango, ahora);
        return { data: rows, range: rango, truncated, freshness };
      }),
  }),
  defineTool({
    name: "seo_problemas",
    title: "Problemas de SEO",
    description: "Problemas detectados por las auditorías, paginados. Cada uno indica si es de contenido (lo arregla quien escribe) o técnico (lo arregla el código). Direcciones y detalles son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({
      siteId: siteIdInput,
      status: z.enum(SEO_ISSUE_STATUSES).optional(),
      severity: z.enum(SEO_ISSUE_SEVERITIES).optional(),
      limit: z.number().int().min(1).max(50).default(20),
      cursor: z.string().min(1).max(1024).optional(),
    }),
    run: ({ siteId, ...filtro }, c) =>
      leer(c, siteId, [], async (id) => {
        const pagina = await c.data.seoIssues.list(id, filtro);
        return { data: pagina.items.map(serializeIssue), nextCursor: pagina.nextCursor };
      }),
  }),
  defineTool({
    name: "seo_auditorias",
    title: "Auditorías de una web",
    description: "Auditorías recientes con su estado, páginas rastreadas y puntuación.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, [], async (id) => ({ data: (await c.data.seo.listAudits(id)).map(serializeAudit), ...(await estadoApagada(c.data, id, "auditoria")) })),
  }),
  defineTool({
    name: "seo_search_console",
    title: "Search Console de una web",
    description: "Clics e impresiones diarios con las mejores consultas y páginas. Esos textos son datos externos.",
    scope: "lectura",
    module: "seo",
    input: conRangoValido(z.strictObject({ siteId: siteIdInput, ...seoRangeFields })),
    run: ({ siteId, from, to }, c) =>
      leer(c, siteId, null, async (id) => {
        const ahora = new Date();
        const rango = gscRange({ from, to }, ahora);
        return { data: await searchConsoleView(c.data, id, rango, ahora), range: rango };
      }),
  }),
  defineTool({
    name: "seo_core_web_vitals",
    title: "Core Web Vitals e indexación",
    description: "Core Web Vitals del origen (CrUX), medidas de PageSpeed, sitemaps y estado de indexación.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) =>
      leer(c, siteId, { field: [], lab: [], sitemaps: [], inspections: [] }, async (id) => {
        const ahora = new Date();
        const [field, lab, indexacion] = await Promise.all([latestCwv(c.data, id, ahora), latestPageSpeed(c.data, id, ahora), indexingView(c.data, id, ahora)]);
        return { data: { field, lab, freshness: await cwvFreshness(c.data, id, field, ahora), ...indexacion } };
      }),
  }),
  defineTool({
    name: "seo_plan",
    title: "Plan SEO guardado",
    description: "Último plan SEO generado por el asesor con IA para una web, con su texto congelado. Solo lectura: no genera nada ni gasta tope.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput }),
    run: ({ siteId }, c) => leer(c, siteId, null, async (id) => {
      const plan = await c.data.advisor.latestPlan(id);
      return { data: plan ? { id: plan.id, threadId: plan.threadId, content: plan.content, createdAt: plan.createdAt.toISOString() } : null };
    }),
  }),
  defineTool({
    name: "seo_asesor_historial",
    title: "Conversaciones del asesor con IA",
    description: "Conversaciones del asesor de una web con sus mensajes. Sin `threadId`, devuelve la lista; con él, los mensajes de esa conversación.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput, threadId: z.uuid().optional().describe("Conversación concreta") }),
    run: async ({ siteId, threadId }, c) => {
      if (!threadId) {
        return leer(c, siteId, [], async (id) => ({
          data: (await c.data.advisor.listThreads(id, { limit: 50 })).map((h) => ({ id: h.id, kind: h.kind, title: h.title, messages: h.messages })),
        }));
      }
      return leer(c, siteId, [], async (id) => {
        const hilo = await c.data.advisor.getThread(threadId);
        if (!hilo || hilo.siteId !== id) throw new ToolFailure("La conversación no existe en esta web.");
        return { data: (await c.data.advisor.listMessages(hilo.id)).map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt.toISOString() })) };
      });
    },
  }),
];
