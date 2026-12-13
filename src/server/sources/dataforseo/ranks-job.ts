import { SEO_RANK_DEPTH } from "../../../shared/seo";
import type { TaskPayload } from "../../../shared/tag-check";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import { createSeoBudget } from "../../seo/budget";
import type { JobContext } from "../../worker/jobs";
import { createSerpClient } from "./serp";

export const RANKS_SOURCE = "seo_posiciones";

const diaMadrid = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export interface RanksSummary {
  read: number;
  notInTop: number;
  skipped: number;
  budgetExhausted: boolean;
  /** La función de posiciones está apagada para la web: no se lee nada más. */
  funcionApagada?: boolean;
}

/**
 * Lectura de posiciones de una web: una llamada por palabra activa, saltándose las que ya tienen lectura del día.
 * Sin resultado en el top 20 se guarda como posición nula, no como error. Si el presupuesto se agota a mitad,
 * se detiene el resto y se devuelve el resumen para que el trabajo quede marcado.
 */
export async function readRanksForSite(contexto: JobContext, ids: { workspaceId: string; siteId: string }, date: string, now: () => Date = () => new Date()): Promise<RanksSummary> {
  const data = contexto.getData(ids.workspaceId);
  const web = await data.sites.get(ids.siteId);
  const resumen: RanksSummary = { read: 0, notInTop: 0, skipped: 0, budgetExhausted: false };
  if (!web) return resumen;
  const deps = { db: contexto.db, getData: contexto.getData, transport: contexto.transport, logger: contexto.logger, now };
  const budget = createSeoBudget({ db: contexto.db, workspaceId: ids.workspaceId, logger: contexto.logger, now });
  const cliente = createSerpClient(deps, budget);
  const palabras = (await data.seo.listKeywords(ids.siteId)).filter((k) => k.active);
  for (const palabra of palabras) {
    if (await data.seoRanks.exists(palabra.id, date)) {
      resumen.skipped += 1;
      continue;
    }
    const lectura = await cliente.readKeyword({ ...ids, domain: web.domain }, palabra, date);
    if (lectura === "presupuesto_agotado") {
      resumen.budgetExhausted = true;
      break;
    }
    if (lectura === "funcion_apagada") {
      resumen.funcionApagada = true;
      break;
    }
    if (lectura === "gasto_previo") {
      resumen.skipped += 1;
      continue;
    }
    await data.seoRanks.record({ siteId: ids.siteId, keywordId: palabra.id, date, position: lectura.position, url: lectura.url, serpFeatures: lectura.serpFeatures }, now());
    if (lectura.position === null) resumen.notInTop += 1;
    resumen.read += 1;
  }
  contexto.logger.info({ evento: "seo.posiciones.lote", ...ids, date, profundidad: SEO_RANK_DEPTH, ...resumen }, "Lectura de posiciones terminada");
  return resumen;
}

/** Trabajo de lectura de posiciones: idempotente, un solo trabajo por web y con el fallo anotado en su `sync_job`. */
export async function runRanksTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: "seo.posiciones", espacio: carga.workspaceId, siteId: carga.siteId, fuente: RANKS_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== RANKS_SOURCE || registro.status === "completado") {
    logger.warn({ ...base, causa: "registro-inexistente-o-completado" }, "Lectura de posiciones descartada");
    return;
  }
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${RANKS_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      const resumen = await readRanksForSite(contexto, { workspaceId: carga.workspaceId, siteId: carga.siteId }, diaMadrid(new Date()));
      if (resumen.funcionApagada) {
        await data.syncJobs.markFailed(carga.syncJobId, "descartado_funcion_apagada", "La lectura de posiciones está apagada para esta web: no se ha leído nada más.");
        return;
      }
      if (resumen.budgetExhausted) {
        await data.syncJobs.markFailed(carga.syncJobId, "presupuesto_agotado", `Presupuesto mensual agotado: ${resumen.read} palabras leídas y el resto sin leer.`);
        return;
      }
      await data.syncJobs.markCompleted(carga.syncJobId, resumen.read);
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}
