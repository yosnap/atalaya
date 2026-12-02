import { z } from "zod";
import { reportInputSchema, reportUpdateSchema } from "../../shared/report-schema";
import type { Report, ReportDeliverySummary } from "../db/repositories/reports";
import { ApiError } from "../http/api-error";
import { activeLinkInfo, revokeLink } from "../reports/links";
import { createReport, updateReport } from "../reports/service";
import { isUuid, parse, queryOf, readJsonBody, requireSite } from "./route-kit";
import type { ApiRoute, RouteContext } from "./routes";

/**
 * Informes de cliente. La API y el MCP solo crean, editan, revocan y consultan: emitir o regenerar un enlace da un
 * token en claro y eso solo se hace desde la web. Ninguna respuesta lleva token, correo ni huella del destinatario.
 */

const serializeReport = (r: Report) => ({
  id: r.id,
  siteId: r.siteId,
  name: r.name,
  sections: r.sections,
  period: r.period,
  schedule: r.schedule,
  nextSendAt: r.nextSendAt?.toISOString() ?? null,
  aiSummary: r.aiSummary,
  active: r.active,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const serializeDelivery = (d: ReportDeliverySummary) => ({
  id: d.id,
  periodKey: d.periodKey,
  scheduledFor: d.scheduledFor.toISOString(),
  status: d.status,
  attempts: d.attempts,
  errorCode: d.errorCode,
  sentAt: d.sentAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
});

const noExiste = () => new ApiError(404, "no_encontrado", "El informe no existe.");

async function reportOf(c: RouteContext): Promise<Report> {
  if (!isUuid(c.params.id)) throw noExiste();
  const informe = await c.data.reports.get(c.params.id);
  if (!informe) throw noExiste();
  return informe;
}

async function linkState(c: RouteContext, informe: Report) {
  const enlace = await activeLinkInfo(c.db, c.grant.workspaceId, informe.id);
  return enlace ? { active: true, createdAt: enlace.createdAt.toISOString(), expiresAt: enlace.expiresAt.toISOString() } : { active: false, createdAt: null, expiresAt: null };
}

const deliveriesQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

export const REPORT_ROUTES: readonly ApiRoute[] = [
  {
    method: "GET",
    path: "/reports",
    scope: "lectura",
    summary: "Informes del espacio.",
    handler: async (c) => ({ status: 200, body: { data: (await c.data.reports.listAll()).map(serializeReport) } }),
  },
  {
    method: "GET",
    path: "/sites/:id/reports",
    scope: "lectura",
    summary: "Informes de una web.",
    handler: async (c) => {
      const web = await requireSite(c.params.id, (id) => c.data.sites.get(id));
      return { status: 200, body: { data: (await c.data.reports.listBySite(web.id)).map(serializeReport) } };
    },
  },
  {
    method: "POST",
    path: "/sites/:id/reports",
    scope: "escritura:nucleo",
    summary: "Crea un informe de una web (secciones, periodo, programación y resumen por IA).",
    handler: async (c) => {
      const web = await requireSite(c.params.id, (id) => c.data.sites.get(id));
      const datos = parse(reportInputSchema, await readJsonBody(c));
      const creado = await createReport({ getData: () => c.data }, { workspaceId: c.grant.workspaceId, siteId: web.id, datos });
      return { status: 201, body: { data: serializeReport(creado) } };
    },
  },
  {
    method: "GET",
    path: "/reports/:id",
    scope: "lectura",
    summary: "Detalle de un informe y estado de su enlace (sin el token).",
    handler: async (c) => {
      const informe = await reportOf(c);
      return { status: 200, body: { data: { ...serializeReport(informe), link: await linkState(c, informe) } } };
    },
  },
  {
    method: "PATCH",
    path: "/reports/:id",
    scope: "escritura:nucleo",
    summary: "Edita un informe o lo activa y desactiva con `active`. Nada se borra.",
    handler: async (c) => {
      const informe = await reportOf(c);
      const cambios = parse(reportUpdateSchema, await readJsonBody(c));
      const editado = await updateReport({ getData: () => c.data }, { workspaceId: c.grant.workspaceId, reportId: informe.id, cambios });
      return { status: 200, body: { data: serializeReport(editado) } };
    },
  },
  {
    method: "GET",
    path: "/reports/:id/deliveries",
    scope: "lectura",
    summary: "Historial de envíos de un informe: periodo, estado y código de error, sin destinatario.",
    handler: async (c) => {
      const informe = await reportOf(c);
      const { limit } = parse(deliveriesQuerySchema, queryOf(c.url));
      return { status: 200, body: { data: (await c.data.reports.listDeliveries(informe.id, limit)).map(serializeDelivery) } };
    },
  },
  {
    method: "DELETE",
    path: "/reports/:id/link",
    scope: "escritura:nucleo",
    summary: "Revoca el enlace activo del informe y cierra sus sesiones. Emitir un enlace nuevo solo se hace desde la web.",
    handler: async (c) => {
      const informe = await reportOf(c);
      const revocado = await revokeLink(c.db, { workspaceId: c.grant.workspaceId, reportId: informe.id });
      return { status: 200, body: { data: { revoked: revocado } } };
    },
  },
];
