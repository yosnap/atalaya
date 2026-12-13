import type { TaskPayload } from "../../../shared/tag-check";
import { registrarFallo, withSourceLock } from "../../sync/engine";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "../../seo/budget";
import { FeatureDisabledError } from "../../seo/feature-disabled";
import { lunesDeMadrid, primerDiaDeMesMadrid } from "../../seo/madrid-week";
import type { JobContext } from "../../worker/jobs";
import { backlinksParcial, createCompetitorsClient } from "./competitors";

export const COMPETITORS_SOURCE = "seo_competidores";
export const BACKLINKS_SOURCE = "seo_backlinks";

export interface CompetitorsSummary {
  read: number;
  skipped: number;
  budgetExhausted: boolean;
  /** La función de competidores está apagada para la web: no se lee nada más. */
  funcionApagada?: boolean;
}

/**
 * Lectura semanal de los competidores activos de una web: una tarea por competidor y semana, saltando los ya
 * leídos. Si el presupuesto se agota se detiene el resto; una referencia ya comprometida se da por leída.
 */
export async function readCompetitorsForSite(contexto: JobContext, ids: { workspaceId: string; siteId: string }, ahora: Date = new Date()): Promise<CompetitorsSummary> {
  const data = contexto.getData(ids.workspaceId);
  const resumen: CompetitorsSummary = { read: 0, skipped: 0, budgetExhausted: false };
  const semana = lunesDeMadrid(ahora);
  const deps = { db: contexto.db, getData: contexto.getData, transport: contexto.transport, logger: contexto.logger, now: () => ahora };
  const budget = createSeoBudget({ db: contexto.db, workspaceId: ids.workspaceId, logger: contexto.logger, now: () => ahora });
  const cliente = createCompetitorsClient(deps, budget);
  for (const competidor of await data.seoCompetitors.listActive(ids.siteId)) {
    if (await data.seoCompetitors.hasWeek(ids.siteId, competidor.id, semana)) {
      resumen.skipped += 1;
      continue;
    }
    try {
      const lectura = await cliente.rastrearCompetidor(ids, { id: competidor.id, domain: competidor.domain }, semana);
      await data.seoCompetitors.replaceWeek(ids.siteId, competidor.id, semana, lectura.filas, ahora);
      resumen.read += 1;
    } catch (error) {
      if (error instanceof FeatureDisabledError) {
        resumen.funcionApagada = true;
        break;
      }
      if (error instanceof BudgetExceededError) {
        resumen.budgetExhausted = true;
        break;
      }
      if (error instanceof DuplicateReservationError) {
        resumen.skipped += 1;
        // La semana solo cuenta como leída si hay datos guardados: una referencia sin lectura es un gasto cuyo dato se perdió.
        if (!(await data.seoCompetitors.hasWeek(ids.siteId, competidor.id, semana))) {
          contexto.logger.error({ evento: "seo.competidores.lectura_sin_guardar", ...ids, competidorId: competidor.id, semana }, "La semana ya tiene gasto registrado pero ninguna lectura guardada: el dato pagado no se recupera solo");
        }
        continue;
      }
      throw error;
    }
  }
  contexto.logger.info({ evento: "seo.competidores.lote", ...ids, semana, ...resumen }, "Lectura de competidores terminada");
  return resumen;
}

/** Lectura mensual de backlinks de una web (resumen y dominios de más autoridad). */
export async function readBacklinksForSite(contexto: JobContext, ids: { workspaceId: string; siteId: string }, ahora: Date = new Date()): Promise<"leido" | "ya_leido" | "presupuesto_agotado" | "gasto_previo" | "funcion_apagada"> {
  const data = contexto.getData(ids.workspaceId);
  const web = await data.sites.get(ids.siteId);
  if (!web) return "ya_leido";
  const mes = primerDiaDeMesMadrid(ahora);
  if (await data.seoBacklinks.hasMonth(ids.siteId, mes)) return "ya_leido";
  const deps = { db: contexto.db, getData: contexto.getData, transport: contexto.transport, logger: contexto.logger, now: () => ahora };
  const budget = createSeoBudget({ db: contexto.db, workspaceId: ids.workspaceId, logger: contexto.logger, now: () => ahora });
  try {
    const lectura = await createCompetitorsClient(deps, budget).leerBacklinks(ids, web.domain, mes.slice(0, 7));
    await data.seoBacklinks.replaceMonth(ids.siteId, mes, web.domain, lectura.resumen, lectura.dominios, ahora, lectura.dominiosCompletos);
    contexto.logger.info({ evento: "seo.backlinks.lectura", ...ids, mes, dominios: lectura.dominios.length, costeUsd: lectura.costeUsd }, "Lectura de backlinks terminada");
    return "leido";
  } catch (error) {
    // Si el resumen ya estaba pagado y los dominios fallaron, se guarda lo pagado antes de dar cuenta del fallo.
    const parcial = backlinksParcial(error);
    if (parcial) {
      await data.seoBacklinks.replaceMonth(ids.siteId, mes, web.domain, parcial.resumen, [], ahora, false);
      contexto.logger.error({ evento: "seo.backlinks.dominios_no_obtenidos", ...ids, mes, causa: error instanceof Error ? error.name : "desconocida" }, "Resumen de backlinks guardado sin la lista de dominios");
    }
    if (error instanceof FeatureDisabledError) return "funcion_apagada";
    if (error instanceof BudgetExceededError) return "presupuesto_agotado";
    if (error instanceof DuplicateReservationError) {
      contexto.logger.error({ evento: "seo.backlinks.lectura_sin_guardar", ...ids, mes }, "El mes ya tiene gasto registrado pero ninguna lectura guardada: el dato pagado no se recupera solo");
      return "gasto_previo";
    }
    throw error;
  }
}

async function ejecutar(fuente: string, carga: TaskPayload, contexto: JobContext, cuerpo: () => Promise<{ fallo?: string; apagada?: boolean; leidas: number }>): Promise<void> {
  const { getData, logger } = contexto;
  const data = getData(carga.workspaceId);
  const base = { evento: fuente, espacio: carga.workspaceId, siteId: carga.siteId, fuente, syncJobId: carga.syncJobId };
  const registro = await data.syncJobs.get(carga.syncJobId);
  if (!registro || registro.siteId !== carga.siteId || registro.source !== fuente || registro.status === "completado") {
    logger.warn({ ...base, causa: "registro-inexistente-o-completado" }, "Lectura descartada");
    return;
  }
  try {
    await withSourceLock(contexto.db, `sync:${carga.workspaceId}:${carga.siteId}:${fuente}`, async () => {
      if (!(await data.syncJobs.markStarted(carga.syncJobId))) return;
      const r = await cuerpo();
      if (r.apagada) {
        await data.syncJobs.markFailed(carga.syncJobId, "descartado_funcion_apagada", "La función está apagada para esta web: no se ha leído nada más.");
        return;
      }
      if (r.fallo) {
        await data.syncJobs.markFailed(carga.syncJobId, "presupuesto_agotado", r.fallo);
        return;
      }
      await data.syncJobs.markCompleted(carga.syncJobId, r.leidas);
    });
  } catch (error) {
    await registrarFallo(error, carga, contexto, undefined, base);
  }
}

export function runCompetitorsTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  return ejecutar(COMPETITORS_SOURCE, carga, contexto, async () => {
    const r = await readCompetitorsForSite(contexto, { workspaceId: carga.workspaceId, siteId: carga.siteId });
    if (r.funcionApagada) return { leidas: r.read, apagada: true };
    return r.budgetExhausted ? { leidas: r.read, fallo: `Presupuesto mensual agotado: ${r.read} competidores leídos y el resto sin leer.` } : { leidas: r.read };
  });
}

export function runBacklinksTask(carga: TaskPayload, contexto: JobContext): Promise<void> {
  return ejecutar(BACKLINKS_SOURCE, carga, contexto, async () => {
    const r = await readBacklinksForSite(contexto, { workspaceId: carga.workspaceId, siteId: carga.siteId });
    if (r === "funcion_apagada") return { leidas: 0, apagada: true };
    return r === "presupuesto_agotado" ? { leidas: 0, fallo: "Presupuesto mensual agotado: backlinks sin leer este mes." } : { leidas: r === "leido" ? 1 : 0 };
  });
}
