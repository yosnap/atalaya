import { reportInputSchema, reportUpdateSchema } from "../../shared/report-schema";
import type { WorkspaceData } from "../db";
import { ReportNotFoundError } from "../db/errors";
import type { Report } from "../db/repositories/reports";
import { computeNextSendAt } from "./schedule";

export interface ReportsDeps {
  getData: (workspaceId: string) => WorkspaceData;
  now?: () => Date;
}

const ahora = (deps: ReportsDeps) => (deps.now ?? (() => new Date()))();

/** Crea un informe de una web. La programación decide `next_send_at`; sin programación queda en `null`. */
export async function createReport(deps: ReportsDeps, input: { workspaceId: string; siteId: string; datos: unknown }): Promise<Report> {
  const datos = reportInputSchema.parse(input.datos);
  const nextSendAt = computeNextSendAt(datos.schedule, ahora(deps));
  return deps.getData(input.workspaceId).reports.create(input.siteId, { ...datos, nextSendAt });
}

/**
 * Edita un informe. Si cambia la programación o se reactiva, se recalcula el próximo envío; desactivar lo deja en
 * `null` (nunca se borra nada). Un informe desactivado no se programa aunque tenga programación.
 */
export async function updateReport(deps: ReportsDeps, input: { workspaceId: string; reportId: string; cambios: unknown }): Promise<Report> {
  const cambios = reportUpdateSchema.parse(input.cambios);
  const repo = deps.getData(input.workspaceId).reports;
  const actual = await repo.get(input.reportId);
  if (!actual) throw new ReportNotFoundError();
  const activo = cambios.active ?? actual.active;
  const programacion = cambios.schedule ?? actual.schedule;
  const recalcular = cambios.schedule !== undefined || (cambios.active === true && !actual.active);
  const valores: Parameters<typeof repo.update>[1] = { ...cambios };
  if (!activo) valores.nextSendAt = null;
  else if (recalcular) valores.nextSendAt = computeNextSendAt(programacion, ahora(deps));
  const actualizado = await repo.update(input.reportId, valores);
  // El PDF guardado solo se invalida si cambió lo que se compone (nombre, secciones, periodo o resumen):
  // activar, desactivar o reprogramar el envío no cambia el documento.
  const compone = ["name", "sections", "period", "aiSummary"].some((campo) => campo in cambios);
  if (compone) await repo.expirePdfs(input.reportId);
  return actualizado;
}

export const setReportActive = (deps: ReportsDeps, input: { workspaceId: string; reportId: string; active: boolean }) =>
  updateReport(deps, { workspaceId: input.workspaceId, reportId: input.reportId, cambios: { active: input.active } });

export const getReport = (deps: ReportsDeps, workspaceId: string, reportId: string) => deps.getData(workspaceId).reports.get(reportId);
export const listSiteReports = (deps: ReportsDeps, workspaceId: string, siteId: string) => deps.getData(workspaceId).reports.listBySite(siteId);
