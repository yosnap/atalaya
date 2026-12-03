import { z } from "zod";
import { serializeDelivery, serializeReport } from "../api/reports-serializers";
import { activeLinkInfo } from "../reports/links";
import { defineTool, ToolFailure, type McpTool } from "./tool-kit";

/**
 * Herramientas MCP de informes. Solo leen: crear, editar y revocar enlaces se hace por la API REST con su esquema Zod,
 * y emitir un enlace solo desde la web. Ninguna respuesta lleva token, correo del destinatario ni huella.
 */

export const REPORT_TOOLS: readonly McpTool[] = [
  defineTool({
    name: "informes_listar",
    title: "Listar informes",
    description: "Informes de cliente del espacio o de una web: secciones, periodo, programación, próximo envío y si tienen un enlace activo (sin el enlace).",
    scope: "lectura",
    input: z.object({ siteId: z.uuid().optional().describe("Identificador de la web; sin él, todos los informes del espacio") }).strict(),
    run: async ({ siteId }, { data, db, grant }) => {
      if (siteId && !(await data.sites.get(siteId))) throw new ToolFailure("La web no existe en este espacio.");
      const informes = siteId ? await data.reports.listBySite(siteId) : await data.reports.listAll();
      const salida = [];
      for (const informe of informes) {
        const enlace = await activeLinkInfo(db, grant.workspaceId, informe.id);
        salida.push({ ...serializeReport(informe), link: { active: Boolean(enlace), expiresAt: enlace?.expiresAt.toISOString() ?? null } });
      }
      return { data: salida };
    },
  }),
  defineTool({
    name: "informes_envios",
    title: "Historial de envíos de un informe",
    description: "Envíos de un informe, del más reciente al más antiguo: periodo, estado (pendiente, enviado, sin destinatario, fallido, incierto) y código de error. No incluye destinatario.",
    scope: "lectura",
    input: z.object({ reportId: z.uuid().describe("Identificador del informe"), limit: z.number().int().min(1).max(100).default(50) }).strict(),
    run: async ({ reportId, limit }, { data }) => {
      if (!(await data.reports.get(reportId))) throw new ToolFailure("El informe no existe en este espacio.");
      return { data: (await data.reports.listDeliveries(reportId, limit)).map(serializeDelivery) };
    },
  }),
];
