import type { TaskPayload } from "../../../shared/tag-check";
import { createGuardedRequester } from "../../connectors/connector";
import { createFxRatesRepository } from "../../db/repositories/fx-rates";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import type { JobContext } from "../../worker/jobs";
import { parseEcbRates } from "./ecb";

export const FX_SOURCE = "tipos_cambio";
export const ECB_RATES_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";

/**
 * Descarga los tipos de cambio de los últimos 90 días del BCE y guarda los que falten (idempotente por fecha y
 * moneda). Es un dato público sin credenciales, pero sale por el cerrojo del módulo `campanas`.
 */
export async function runFxRatesTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  const { getData, logger, db, transport } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "campanas.tipos_cambio", espacio: carga.workspaceId, siteId: carga.siteId, fuente: FX_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== FX_SOURCE) {
    logger.warn({ ...base, causa: "registro-inexistente" }, "Tipos de cambio descartados: su registro no existe en el espacio");
    return;
  }
  if (registro.status === "completado") return;
  const pedir = createGuardedRequester({ transport, module: "campanas", db });
  try {
    await withSourceLock(db, `sync:${carga.workspaceId}:${carga.siteId}:${FX_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      const respuesta = await pedir({ workspaceId: carga.workspaceId, siteId: carga.siteId }, { url: ECB_RATES_URL, method: "GET", headers: { accept: "application/xml" } });
      if (respuesta.status < 200 || respuesta.status >= 300) throw new Error(`El BCE respondió con el estado ${respuesta.status}.`);
      const tipos = parseEcbRates(respuesta.body);
      if (tipos.length === 0) throw new Error("El BCE devolvió un documento sin tipos de cambio.");
      const nuevos = await createFxRatesRepository(db).saveMissing(tipos);
      await data.syncJobs.markCompleted(carga.syncJobId, nuevos);
      logger.info({ ...base, leidos: tipos.length, nuevos }, "Tipos de cambio del BCE guardados");
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}
