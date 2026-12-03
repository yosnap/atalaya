import type { Report, ReportDeliverySummary } from "../db/repositories/reports";

/** Forma pública de un informe y de un envío, común a la API REST y al MCP: sin token, correo ni huella. */

export const serializeReport = (r: Report) => ({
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

export const serializeDelivery = (d: ReportDeliverySummary) => ({
  id: d.id,
  periodKey: d.periodKey,
  scheduledFor: d.scheduledFor.toISOString(),
  status: d.status,
  attempts: d.attempts,
  errorCode: d.errorCode,
  sentAt: d.sentAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
});
