import { z } from "zod";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "../../shared/seo";
import { SEO_MODULE_OFF_WARNING } from "../../shared/seo-api-schema";
import { isoDay } from "../../shared/sync-schema";
import {
  indexingView,
  latestCwv,
  latestPageSpeed,
  searchConsoleView,
  seoRange,
  seoSummary,
  serializeAudit,
  serializeIssue,
  serializeKeyword,
  serializeRank,
} from "../seo/read-model";
import { defineTool, ToolFailure, type McpTool, type ToolContext } from "./tool-kit";

/**
 * Herramientas MCP del módulo SEO. Solo leen (alcance `lectura`); ninguna escribe ni lanza auditorías. Un módulo
 * apagado en el espacio las oculta; apagado solo en una web, responden vacío con aviso. El texto externo sale
 * bajo `datosExternos`, igual que en la API REST.
 */

const siteIdInput = z.uuid().describe("Identificador de la web");
const rangeInput = { from: isoDay.optional(), to: isoDay.optional() };

async function leer(contexto: ToolContext, siteId: string, vacio: unknown, lectura: (siteId: string) => Promise<Record<string, unknown>>) {
  const web = await contexto.data.sites.get(siteId);
  if (!web) throw new ToolFailure("La web no existe en este espacio.");
  if (!(await contexto.data.modules.isActive("seo", web.id))) return { data: vacio, moduleActive: false, warning: SEO_MODULE_OFF_WARNING };
  return { ...(await lectura(web.id)), moduleActive: true };
}

export const SEO_TOOLS: readonly McpTool[] = [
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
    input: z.strictObject({ siteId: siteIdInput, ...rangeInput }),
    run: ({ siteId, from, to }, c) =>
      leer(c, siteId, [], async (id) => {
        const rango = seoRange({ from, to }, new Date());
        return { data: (await c.data.seoRanks.list(id, rango.from, rango.to)).map(serializeRank), range: rango };
      }),
  }),
  defineTool({
    name: "seo_problemas",
    title: "Problemas de SEO",
    description: "Problemas detectados por las auditorías, paginados. Direcciones y detalles son datos externos.",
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
    run: ({ siteId }, c) => leer(c, siteId, [], async (id) => ({ data: (await c.data.seo.listAudits(id)).map(serializeAudit) })),
  }),
  defineTool({
    name: "seo_search_console",
    title: "Search Console de una web",
    description: "Clics e impresiones diarios con las mejores consultas y páginas. Esos textos son datos externos.",
    scope: "lectura",
    module: "seo",
    input: z.strictObject({ siteId: siteIdInput, ...rangeInput }),
    run: ({ siteId, from, to }, c) =>
      leer(c, siteId, null, async (id) => {
        const rango = seoRange({ from, to }, new Date());
        return { data: await searchConsoleView(c.data, id, rango), range: rango };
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
        return { data: { field, lab, ...indexacion } };
      }),
  }),
];
