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
import type { TareaGeo } from "../../db/repositories/seo-geo";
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

  /** El gasto se da por hecho con la estimación (pudo cobrarse) y la tarea se cierra como fallida. */
  async function cerrarComoFallida(tarea: TareaGeo, codigo: string, mensaje: string): Promise<void> {
    await budget.settleByReference(referenciaGeo(tarea.questionId, tarea.provider, tarea.weekStart), estimateLlmTaskUsd());
    await data.seoGeo.markFailed(ids.siteId, tarea.id, codigo);
    logger.error({ evento: `seo.geo.${codigo}`, ...ids, taskId: tarea.id, provider: tarea.provider }, mensaje);
    resumen.failed += 1;
  }

  /** Errores que cortan la ronda entera (función apagada, sin presupuesto); el resto se aísla por tarea. */
  const esDeRonda = (error: unknown) => error instanceof FeatureDisabledError || error instanceof BudgetExceededError;

  try {
    for (const tarea of await data.seoGeo.listTasks(ids.siteId, ["pendiente"], semana, { soloEnviables: true })) {
      if (!modelos.has(tarea.provider)) continue;
      try {
        const { taskId } = await cliente.publicar(ids, { questionId: tarea.questionId, provider: tarea.provider, semana, pregunta: tarea.question });
        await data.seoGeo.markSent(ids.siteId, tarea.id, taskId, ahora);
        resumen.published += 1;
      } catch (error) {
        if (error instanceof DuplicateReservationError) {
          // La referencia ya tiene gasto pero la tarea no llegó a guardar su id: un cobro ambiguo o un fallo al guardar.
          // No se puede recuperar el id, así que se cierra con la estimación en vez de dejarla colgada para siempre.
          await cerrarComoFallida(tarea, "cobro_ambiguo", "Tarea con gasto previo y sin identificador del proveedor: gasto confirmado con la estimación");
          continue;
        }
        if (esDeRonda(error)) throw error;
        logger.error({ evento: "seo.geo.publicar_fallida", ...ids, taskId: tarea.id, provider: tarea.provider, err: error }, "No se pudo publicar la pregunta: se reintenta en la próxima ronda");
      }
    }

    const enviadas = await data.seoGeo.listTasks(ids.siteId, ["enviada"]);
    const listasPor = new Map<string, Set<string> | null>();
    for (const tarea of enviadas) {
      if (!tarea.providerTaskId) continue;
      const vencida = ahora.getTime() - (tarea.sentAt ?? tarea.requestedAt).getTime() > GEO_PLAZO_MAXIMO_MS;
      try {
        if (!listasPor.has(tarea.provider)) {
          try {
            listasPor.set(tarea.provider, await cliente.listas(ids, tarea.provider));
          } catch (error) {
            if (esDeRonda(error)) throw error;
            listasPor.set(tarea.provider, null);
            throw error;
          }
        }
        const listas = listasPor.get(tarea.provider);
        if (!listas) {
          // La consulta de esta familia ya falló en esta ronda: solo se cierra la que pasó el plazo.
          if (vencida) await cerrarComoFallida(tarea, "error_proveedor", "Tarea con errores del proveedor tras el plazo: gasto confirmado con la estimación");
          continue;
        }
        if (!listas.has(tarea.providerTaskId)) {
          if (vencida) await cerrarComoFallida(tarea, "sin_resultado", "Tarea sin resultado tras el plazo: gasto confirmado con la estimación");
          continue;
        }
        // Un resultado vacío puede ser transitorio: se lee una segunda vez antes de darlo por ilegible.
        const recogida = (await cliente.recoger(ids, tarea.provider, tarea.providerTaskId)) ?? (await cliente.recoger(ids, tarea.provider, tarea.providerTaskId));
        if (!recogida) {
          await cerrarComoFallida(tarea, "respuesta_ilegible", "Respuesta pagada que no se pudo interpretar");
          continue;
        }
        const deteccion = detectarMencion({ texto: recogida.respuesta.texto, fuentes: recogida.respuesta.fuentes, dominio: web.domain, nombre: web.name });
        // Primero se guarda la respuesta y después se confirma el gasto: si falla el guardado no se pierde lo pagado.
        await data.seoGeo.markDone(ids.siteId, tarea.id, { answer: recogida.respuesta.texto, costUsd: recogida.costeUsd, model: recogida.respuesta.modelo }, deteccion);
        resumen.collected += 1;
        try {
          await budget.settleByReference(referenciaGeo(tarea.questionId, tarea.provider, tarea.weekStart), recogida.costeUsd);
        } catch (error) {
          logger.error({ evento: "seo.geo.confirmar_gasto_fallido", ...ids, taskId: tarea.id, provider: tarea.provider, referenciaId: referenciaGeo(tarea.questionId, tarea.provider, tarea.weekStart), err: error }, "Respuesta guardada pero el gasto sigue reservado: conciliar a mano");
        }
      } catch (error) {
        if (esDeRonda(error)) throw error;
        logger.error({ evento: "seo.geo.recoger_fallida", ...ids, taskId: tarea.id, provider: tarea.provider, err: error }, "No se pudo recoger la tarea: se reintenta en la próxima ronda");
        if (vencida) await cerrarComoFallida(tarea, "error_proveedor", "Tarea con errores del proveedor tras el plazo: gasto confirmado con la estimación").catch((e: unknown) => logger.error({ evento: "seo.geo.cierre_fallido", ...ids, taskId: tarea.id, err: e }, "No se pudo cerrar la tarea vencida"));
      }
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
