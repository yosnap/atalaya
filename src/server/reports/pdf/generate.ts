import type { Logger } from "pino";
import { z } from "zod";
import { reportPeriodSchema, reportSectionSchema } from "../../../shared/report-schema";
import type { Database, WorkspaceData } from "../../db";
import { resolveBranding } from "../branding";
import { composeReport } from "../compose";
import type { PdfRunner } from "./pdf-runner";
import { renderReportHtml } from "./render-html";
import { claimPendingPdfs, failPdf, finishPdf, purgeExpiredPdfs, type PendingPdf } from "./store";

export interface PdfGenerationDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  runner: PdfRunner;
  logger: Logger;
}

/** Compone el informe como lo vería el cliente, lo pasa a HTML y lo imprime con el navegador aislado. */
async function generateOne(deps: PdfGenerationDeps, fila: PendingPdf): Promise<void> {
  const { db, getData, runner, logger } = deps;
  const base = { evento: "informe.pdf", espacio: fila.workspaceId, informe: fila.reportId };
  const data = getData(fila.workspaceId);
  const informe = await data.reports.get(fila.reportId);
  if (!informe?.active) {
    await failPdf(db, fila, "informe_no_disponible");
    logger.warn({ ...base, causa: "informe_no_disponible" }, "PDF descartado: el informe no existe o está desactivado");
    return;
  }
  // El rango se compone con el instante de la petición: el PDF es el del día en que se pidió.
  const vista = await composeReport(
    data,
    {
      marca: await resolveBranding(db, data, fila.workspaceId),
      nombre: informe.name,
      periodo: reportPeriodSchema.parse(informe.period),
      siteId: informe.siteId,
      secciones: z.array(reportSectionSchema).parse(informe.sections),
      resumen: informe.aiSummary ? async (r) => (await data.reportAiSummaries.latest(informe.id, `${r.desde}_${r.hasta}`))?.text : undefined,
    },
    fila.createdAt,
  );
  const resultado = await runner.run({ html: renderReportHtml(vista) });
  if (!resultado.ok) {
    await failPdf(db, fila, resultado.code);
    logger.error({ ...base, causa: resultado.code }, "No se ha podido generar el PDF del informe");
    return;
  }
  await finishPdf(db, fila, resultado.pdf);
  logger.info({ ...base, bytes: resultado.pdf.byteLength, peticionesBloqueadas: resultado.blockedRequests }, "PDF del informe generado");
}

/**
 * Atiende los PDF pendientes y purga los caducados. Un fallo en uno no frena a los demás: se anota en la fila para
 * que la web lo muestre y en el registro. Nunca lanza.
 */
export async function processPendingPdfs(deps: PdfGenerationDeps): Promise<{ generados: number; purgados: number }> {
  let generados = 0;
  const purgados = await purgeExpiredPdfs(deps.db).catch((error) => {
    deps.logger.error({ evento: "informe.pdf.purga", err: error instanceof Error ? { name: error.name } : undefined }, "No se han podido purgar los PDF caducados");
    return 0;
  });
  for (const fila of await claimPendingPdfs(deps.db)) {
    try {
      await generateOne(deps, fila);
      generados += 1;
    } catch (error) {
      await failPdf(deps.db, fila, "error_interno").catch(() => undefined);
      deps.logger.error({ evento: "informe.pdf", espacio: fila.workspaceId, informe: fila.reportId, err: error instanceof Error ? { name: error.name, message: error.message } : undefined }, "Fallo inesperado al generar el PDF del informe");
    }
  }
  return { generados, purgados };
}
