import type { TaskSource } from "../../shared/connection-sources";
import type { SyncSourcePayload } from "../../shared/sync-schema";
import type { JobContext } from "../worker/jobs";
import type { EnqueueSync } from "./collect";
import { SOURCE_STAGGER_SECONDS, planDailyRead } from "./schedule";
import { scheduleSeoTasks } from "./daily-seo";

export interface DailyResult {
  webs: number;
  bloques: number;
  fallidas: number;
}

/**
 * Lectura diaria de un espacio (la dispara su horario). Por cada web y cada fuente conectada, activa y con
 * lector, registra un bloque con el rango de relectura de la fuente y lo encola; las fuentes se escalonan
 * unos minutos. Cada fuente falla por separado.
 */
export async function runDailyReads(workspaceId: string, contexto: JobContext, enqueue: EnqueueSync, ahora = new Date()): Promise<DailyResult> {
  const { logger } = contexto;
  const data = contexto.getData(workspaceId);
  const resultado: DailyResult = { webs: 0, bloques: 0, fallidas: 0 };
  const analiticasActivo = await data.modules.isActive("analiticas");
  const seoActivo = await data.modules.isActive("seo");
  const campanasActivo = await data.modules.isActive("campanas");
  let tiposCambioEncolados = false;
  // Limpieza de flujos OAuth viejos; si falla, la lectura diaria sigue.
  try {
    await data.oauthStates.purgeStale(ahora);
  } catch (error) {
    logger.error({ evento: "oauth.purga_fallida", workspaceId, err: error }, "No se pudieron depurar los flujos OAuth antiguos");
  }
  let cursor: string | undefined;
  do {
    const pagina = await data.sites.listPage({ limit: 100, cursor });
    for (const web of pagina.items) {
      resultado.webs += 1;
      const conexiones = (await data.connections.list(web.id)).filter((c) => c.status === "active" && contexto.readers?.has(c.source) && activoParaLector(contexto.readers.get(c.source), { analiticas: analiticasActivo, seo: seoActivo }));
      let orden = 0;
      for (const conexion of conexiones) {
        const plan = planDailyRead(conexion.source, conexion.dayBasis, ahora);
        if (!plan) continue;
        try {
          const registro = await data.syncJobs.create({ siteId: web.id, source: plan.source as SyncSourcePayload["source"], kind: plan.kind, rangeFrom: plan.rangeFrom, rangeTo: plan.rangeTo });
          await enqueue(
            { workspaceId, siteId: web.id, source: plan.source as SyncSourcePayload["source"], kind: plan.kind, rangeFrom: plan.rangeFrom, rangeTo: plan.rangeTo, syncJobId: registro.id },
            { startAfter: orden * SOURCE_STAGGER_SECONDS },
          );
          resultado.bloques += 1;
          orden += 1;
        } catch (error) {
          resultado.fallidas += 1;
          logger.error({ evento: "sync.diaria_fallida", espacio: workspaceId, siteId: web.id, fuente: plan.source, desde: plan.rangeFrom, hasta: plan.rangeTo, err: error }, "No se pudo preparar la lectura diaria de una fuente");
        }
      }
      if (analiticasActivo) {
        const tareas: TaskSource[] = ["etiquetas"];
        if (contexto.gtmAuditor && (await data.connections.list(web.id)).some((c) => c.source === "gtm" && c.status === "active")) tareas.push("auditoria_gtm");
        const dia = ahora.toISOString().slice(0, 10);
        for (const fuente of tareas) {
          try {
            const registro = await data.syncJobs.create({ siteId: web.id, source: fuente, kind: "diaria", rangeFrom: dia, rangeTo: dia });
            await enqueue({ workspaceId, siteId: web.id, source: fuente, syncJobId: registro.id }, { startAfter: orden * SOURCE_STAGGER_SECONDS });
            resultado.bloques += 1;
            orden += 1;
          } catch (error) {
            resultado.fallidas += 1;
            logger.error({ evento: "sync.diaria_fallida", espacio: workspaceId, siteId: web.id, fuente, err: error }, "No se pudo preparar la tarea diaria de una web");
          }
        }
      }
      // Los tipos de cambio son globales: basta una tarea por espacio y día, y solo si alguna cuenta no está en euros.
      if (campanasActivo && !tiposCambioEncolados && (await necesitaTiposCambio(data, web.id))) {
        tiposCambioEncolados = true;
        const dia = ahora.toISOString().slice(0, 10);
        try {
          const registro = await data.syncJobs.create({ siteId: web.id, source: "tipos_cambio", kind: "diaria", rangeFrom: dia, rangeTo: dia });
          await enqueue({ workspaceId, siteId: web.id, source: "tipos_cambio", syncJobId: registro.id }, { startAfter: orden * SOURCE_STAGGER_SECONDS });
          resultado.bloques += 1;
          orden += 1;
        } catch (error) {
          resultado.fallidas += 1;
          logger.error({ evento: "sync.diaria_fallida", espacio: workspaceId, siteId: web.id, fuente: "tipos_cambio", err: error }, "No se pudo preparar la tarea de tipos de cambio");
        }
      }
      if (seoActivo) {
        const seo = await scheduleSeoTasks({ workspaceId, siteId: web.id }, contexto, enqueue, orden, ahora);
        resultado.bloques += seo.bloques;
        resultado.fallidas += seo.fallidas;
      }
    }
    cursor = pagina.nextCursor ?? undefined;
  } while (cursor);
  logger.info({ evento: "sync.diaria", espacio: workspaceId, ...resultado }, "Lectura diaria preparada");
  return resultado;
}

/** Un lector entra en la lectura diaria si su módulo, o uno con el que comparte la fuente, está activo en el espacio. */
function activoParaLector(lector: { module: string; sharedWith?: readonly string[] } | undefined, activos: Record<string, boolean>): boolean {
  if (!lector) return false;
  // Los módulos sin comprobación previa (campañas) se dejan pasar: el cerrojo de cada petición los decide.
  return [lector.module, ...(lector.sharedWith ?? [])].some((m) => activos[m] ?? m !== "analiticas");
}

/** Hay tipos de cambio que traer si la web tiene alguna cuenta de anuncios activa en una moneda que no es el euro. */
async function necesitaTiposCambio(data: ReturnType<JobContext["getData"]>, siteId: string): Promise<boolean> {
  return (await data.adAccounts.list()).some((c) => c.siteId === siteId && c.status === "activa" && c.currencyCode !== "EUR");
}
