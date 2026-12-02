import { NotFoundError } from "../../connectors/source-reader";
import type { TaskPayload } from "../../../shared/tag-check";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import type { JobContext } from "../../worker/jobs";

export const GTM_AUDIT_SOURCE = "auditoria_gtm";

/**
 * Trabajo diario de la auditoría de solo lectura de GTM de una web: reutiliza el auditor, con un solo
 * trabajo a la vez por web y fuente, idempotente (los hallazgos se concilian) y aislado.
 */
export async function runGtmAuditTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "gtm.auditoria", espacio: carga.workspaceId, siteId: carga.siteId, fuente: GTM_AUDIT_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== GTM_AUDIT_SOURCE) {
    logger.warn({ ...base, causa: "registro-inexistente" }, "Auditoría descartada: su registro no existe en el espacio");
    return;
  }
  if (registro.status === "completado") {
    logger.info({ ...base, causa: "ya-completado" }, "Auditoría omitida: ya se completó");
    return;
  }
  const conexion = (await data.connections.list(carga.siteId)).find((c) => c.source === "gtm");
  if (!contexto.gtmAuditor || !conexion) {
    const codigo = conexion ? "sin_lector" : "conexion_inexistente";
    await data.syncJobs.markFailed(carga.syncJobId, codigo, "No hay conexión de Tag Manager o auditor disponible.");
    logger.warn({ ...base, codigo }, "Auditoría descartada: no se puede ejecutar");
    return;
  }
  const auditor = contexto.gtmAuditor;
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${GTM_AUDIT_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      if (conexion.status !== "active") {
        await data.syncJobs.markFailed(carga.syncJobId, "conexion_desconectada", "La conexión de Tag Manager no está activa.");
        return;
      }
      const resultado = await auditor.audit({ workspaceId: carga.workspaceId, siteId: carga.siteId, connectionId: conexion.id });
      if (!resultado) {
        await data.syncJobs.markFailed(carga.syncJobId, "modulo_apagado", "El módulo de analíticas estaba apagado.");
        return;
      }
      await data.syncJobs.markCompleted(carga.syncJobId, resultado.written);
      logger.info({ ...base, hallazgos: resultado.findings.length, escritos: resultado.written, resueltos: resultado.resolved }, "Auditoría de GTM completada");
    });
  } catch (error) {
    if (error instanceof NotFoundError) logger.warn({ ...base }, "El contenedor de GTM no es válido");
    await registrarFallo(error, carga, contexto, conexion.id, base);
  }
}
