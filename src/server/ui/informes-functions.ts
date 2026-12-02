import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { reportInputSchema, reportUpdateSchema } from "../../shared/report-schema";
import type { InformeDetalleUi, InformesUi, InformeUi } from "../../shared/informes-ui";
import { esGestorDeEspacio } from "../../shared/roles";
import { SiteNotFoundError } from "../db";
import { ReportNotFoundError } from "../db/errors";
import type { Report } from "../db/repositories/reports";
import { createReport, updateReport } from "../reports/service";
import { runUi } from "./run-ui";
import { requireSesionDePanel, type SesionDePanel } from "./session";
import { AnaliticasPermissionError } from "./ui-errors";

const entradaWeb = z.object({ siteId: z.uuid() });
const entradaInforme = z.object({ siteId: z.uuid(), reportId: z.uuid() });

const aInforme = (r: Report): InformeUi => ({
  id: r.id,
  siteId: r.siteId,
  name: r.name,
  sections: r.sections,
  period: r.period as InformeUi["period"],
  schedule: r.schedule,
  nextSendAt: r.nextSendAt ? r.nextSendAt.toISOString() : null,
  aiSummary: r.aiSummary,
  active: r.active,
  createdAt: r.createdAt.toISOString(),
});

async function web(sesion: SesionDePanel, siteId: string) {
  const sitio = await sesion.data.sites.get(siteId);
  if (!sitio) throw new SiteNotFoundError();
  return { id: sitio.id, name: sitio.name, domain: sitio.domain };
}

/** Un informe de otra web o de otro espacio no existe. */
async function informeDe(sesion: SesionDePanel, siteId: string, reportId: string): Promise<Report> {
  const informe = await sesion.data.reports.get(reportId);
  if (!informe || informe.siteId !== siteId) throw new ReportNotFoundError();
  return informe;
}

async function gestor(): Promise<SesionDePanel> {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new AnaliticasPermissionError();
  return sesion;
}

const deps = (s: SesionDePanel) => ({ getData: () => s.data });

export const getInformesWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformesUi>("informes.listar", {}, async () => {
      const { siteId } = entradaWeb.parse(bruto);
      const sesion = await requireSesionDePanel();
      const w = await web(sesion, siteId);
      const informes = await sesion.data.reports.listBySite(siteId);
      return { web: w, puedeGestionar: esGestorDeEspacio(sesion.role), informes: informes.map(aInforme) };
    }),
  );

export const getInformeWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformeDetalleUi>("informes.leer", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionDePanel();
      const w = await web(sesion, siteId);
      return { web: w, puedeGestionar: esGestorDeEspacio(sesion.role), informe: aInforme(await informeDe(sesion, siteId, reportId)) };
    }),
  );

export const crearInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("informes.crear", {}, async () => {
      const { siteId, datos } = z.object({ siteId: z.uuid(), datos: reportInputSchema }).parse(bruto);
      const sesion = await gestor();
      await web(sesion, siteId);
      const creado = await createReport(deps(sesion), { workspaceId: sesion.workspaceId, siteId, datos });
      return { id: creado.id };
    }),
  );

export const editarInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("informes.editar", {}, async () => {
      const { siteId, reportId, cambios } = entradaInforme.extend({ cambios: reportUpdateSchema }).parse(bruto);
      const sesion = await gestor();
      await informeDe(sesion, siteId, reportId);
      await updateReport(deps(sesion), { workspaceId: sesion.workspaceId, reportId, cambios });
      return { id: reportId };
    }),
  );
