import type { Logger } from "pino";
import { z } from "zod";
import { reportPeriodSchema, reportSectionSchema } from "../../shared/report-schema";
import { createSummaryProvider } from "../connectors/ai/factory";
import type { AiFetch } from "../connectors/ai/http-providers";
import type { Database, WorkspaceData } from "../db";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import { ensureAiSummary } from "./ai-summary";
import { resolveBranding } from "./branding";
import { composeReport } from "./compose";

/** Salida de los proveedores por API: `fetch` con límite de plazo; los destinos son los de la configuración del servidor. */
const aiFetch: AiFetch = async (url, init) => {
  const r = await fetch(url, { method: init.method, headers: init.headers, body: init.body, signal: init.signal, redirect: "error" });
  return { status: r.status, text: () => r.text() };
};

/**
 * Compone el informe y genera su resumen por IA para que la página lo muestre. Se llama desde el trabajador al
 * enviar; nunca lanza: cualquier fallo se registra y el informe sale sin resumen.
 */
export async function generarResumenDeInforme(deps: { db: Database; getData: (w: string) => WorkspaceData; logger?: Logger }, entrada: { workspaceId: string; reportId: string }): Promise<void> {
  const logger = deps.logger ?? getLogger();
  try {
    const data = deps.getData(entrada.workspaceId);
    const informe = await data.reports.get(entrada.reportId);
    if (!informe?.active || !informe.aiSummary) return;
    // El interruptor del espacio se comprueba antes de crear el proveedor: apagado, no hay ninguna petición.
    if (!(await data.settings.get()).aiSummariesEnabled) {
      logger.info({ evento: "informe.resumen", informe: informe.id }, "Resumen por IA apagado en el espacio");
      return;
    }
    const provider = createSummaryProvider(getEnv(), { fetch: aiFetch });
    if (!provider) {
      logger.info({ evento: "informe.resumen", informe: informe.id }, "Resumen por IA apagado: el proveedor no tiene credenciales");
      return;
    }
    const vista = await composeReport(data, {
      marca: await resolveBranding(deps.db, data, entrada.workspaceId),
      nombre: informe.name,
      periodo: reportPeriodSchema.parse(informe.period),
      siteId: informe.siteId,
      secciones: z.array(reportSectionSchema).parse(informe.sections),
    });
    await ensureAiSummary({ data, provider, logger }, informe.id, vista);
  } catch (error) {
    logger.error({ evento: "informe.resumen", informe: entrada.reportId, err: error instanceof Error ? { name: error.name } : undefined }, "No se ha podido preparar el resumen por IA");
  }
}
