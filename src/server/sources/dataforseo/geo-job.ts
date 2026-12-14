import type { TaskPayload } from "../../../shared/tag-check";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "../../seo/budget";
import { FeatureDisabledError } from "../../seo/feature-disabled";
import { detectarMencion } from "../../seo/geo-detect";
import { estimateLlmTaskUsd } from "../../seo/prices";
import { lunesDeMadrid } from "../../seo/madrid-week";
import { SEO_MAX_LLM_PROVIDERS } from "../../../shared/seo";
import type { JobContext } from "../../worker/jobs";
import { getLogger } from "../../logger";
import type { DataforseoDeps } from "./account";
import { createGeoClient, referenciaGeo } from "./geo";

export const GEO_SOURCE = "seo_geo";
/** Una tarea sin resultado tras este plazo se da por perdida. */
export const GEO_PLAZO_MAXIMO_MS = 72 * 3_600_000;

export interface GeoSummary {
  published: number;
  collected: number;
  failed: number;
  budgetExhausted: boolean;
  funcionApagada?: boolean;
}

/**
 * Ronda de visibilidad en IA de una web: crea las tareas de la semana, publica las pendientes (con reserva de gasto)
 * y recoge las que el proveedor ya terminó. Máximo `SEO_MAX_LLM_PROVIDERS` modelos por web.
 */
export async function runGeoForSite(deps: DataforseoDeps, ids: { workspaceId: string; siteId: string }, ahora: Date = new Date()): Promise<GeoSummary> {
  const logger = deps.logger ?? getLogger();
  const data = deps.getData(ids.workspaceId);
  const resumen: GeoSummary = { published: 0, collected: 0, failed: 0, budgetExhausted: false };
  const web = await data.sites.get(ids.siteId);
  if (!web) return resumen;
  const semana = lunesDeMadrid(ahora);
  const budget = createSeoBudget({ db: deps.db, workspaceId: ids.workspaceId, logger, now: () => ahora });
  const cliente = createGeoClient(deps, budget);
  const modelos = new Set((await data.seoGeo.getProviders(ids.siteId)).slice(0, SEO_MAX_LLM_PROVIDERS));
  await data.seoGeo.ensureTasks(ids.siteId, semana);

  try {
    for (const tarea of await data.seoGeo.listTasks(ids.siteId, ["pendiente"], semana)) {
      if (!modelos.has(tarea.provider)) continue;
      try {
        const { taskId } = await cliente.publicar(ids, { questionId: tarea.questionId, provider: tarea.provider, semana, pregunta: tarea.question });
        await data.seoGeo.markSent(ids.siteId, tarea.id, taskId);
        resumen.published += 1;
      } catch (error) {
        if (error instanceof DuplicateReservationError) continue;
        throw error;
      }
    }

    const enviadas = await data.seoGeo.listTasks(ids.siteId, ["enviada"]);
    const listasPor = new Map<string, Set<string>>();
    for (const tarea of enviadas) {
      if (!tarea.providerTaskId) continue;
      const ref = referenciaGeo(tarea.questionId, tarea.provider, tarea.weekStart);
      if (!listasPor.has(tarea.provider)) listasPor.set(tarea.provider, await cliente.listas(ids, tarea.provider));
      if (!listasPor.get(tarea.provider)!.has(tarea.providerTaskId)) {
        if (ahora.getTime() - tarea.requestedAt.getTime() > GEO_PLAZO_MAXIMO_MS) {
          // Sin resultado a tiempo: pudo cobrarse, así que se da el gasto por hecho con la estimación en lugar de liberarlo.
          await budget.settleByReference(ref, estimateLlmTaskUsd());
          await data.seoGeo.markFailed(ids.siteId, tarea.id, "sin_resultado");
          logger.error({ evento: "seo.geo.sin_resultado", ...ids, taskId: tarea.id, provider: tarea.provider }, "Tarea sin resultado tras el plazo: gasto confirmado con la estimación");
          resumen.failed += 1;
        }
        continue;
      }
      const recogida = await cliente.recoger(ids, tarea.provider, tarea.providerTaskId);
      if (!recogida) {
        await budget.settleByReference(ref, estimateLlmTaskUsd());
        await data.seoGeo.markFailed(ids.siteId, tarea.id, "respuesta_ilegible");
        logger.error({ evento: "seo.geo.respuesta_ilegible", ...ids, taskId: tarea.id, provider: tarea.provider }, "Respuesta pagada que no se pudo interpretar");
        resumen.failed += 1;
        continue;
      }
      await budget.settleByReference(ref, recogida.costeUsd);
      const deteccion = detectarMencion({ texto: recogida.respuesta.texto, fuentes: recogida.respuesta.fuentes, dominio: web.domain, nombre: web.name });
      await data.seoGeo.markDone(ids.siteId, tarea.id, { answer: recogida.respuesta.texto, costUsd: recogida.costeUsd, model: recogida.respuesta.modelo }, deteccion);
      resumen.collected += 1;
    }
  } catch (error) {
    if (error instanceof FeatureDisabledError) resumen.funcionApagada = true;
    else if (error instanceof BudgetExceededError) resumen.budgetExhausted = true;
    else throw error;
  }
  logger.info({ evento: "seo.geo.ronda", ...ids, semana, ...resumen }, "Ronda de visibilidad en IA terminada");
  return resumen;
}

export async function runGeoTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: GEO_SOURCE, espacio: carga.workspaceId, siteId: carga.siteId, fuente: GEO_SOURCE, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== GEO_SOURCE || registro.status === "completado") {
    logger.warn({ ...base, causa: "registro-inexistente-o-completado" }, "Lectura descartada");
    return;
  }
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${GEO_SOURCE}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      const r = await runGeoForSite({ db: contexto.db, getData: contexto.getData, transport: contexto.transport, logger: contexto.logger }, { workspaceId: carga.workspaceId, siteId: carga.siteId });
      if (r.funcionApagada) await data.syncJobs.markFailed(carga.syncJobId, "descartado_funcion_apagada", "La función está apagada para esta web: no se ha consultado nada más.");
      else if (r.budgetExhausted) await data.syncJobs.markFailed(carga.syncJobId, "presupuesto_agotado", `Presupuesto mensual agotado: ${r.published} preguntas publicadas y el resto sin enviar.`);
      else await data.syncJobs.markCompleted(carga.syncJobId, r.published + r.collected);
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}
