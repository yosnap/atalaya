import { dayInZone } from "../../shared/sync-schema";
import type { TaskSource } from "../../shared/connection-sources";
import { SeoAuditInProgressError } from "../db/repositories/seo";
import { madridMonthRange } from "../seo/madrid-month";
import { esLunesEnMadrid, esPrimeroDeMesEnMadrid } from "../seo/madrid-week";
import type { JobContext } from "../worker/jobs";
import type { EnqueueSync } from "./collect";
import { SOURCE_STAGGER_SECONDS } from "./schedule";

export interface SeoDailyResult {
  bloques: number;
  fallidas: number;
  /** Cuántas tareas se escalonaron: el siguiente trabajo de la web arranca detrás. */
  escalonadas: number;
}

/**
 * Tareas diarias del módulo SEO de una web (ya con el módulo activo): posiciones (si hay palabras activas),
 * Core Web Vitals, lectura de Search Console propia de SEO y, en modo mensual, la solicitud de la auditoría del
 * mes (una por mes natural de Madrid). Cada tarea falla por separado; la auditoría la encola la reconciliación.
 */
export async function scheduleSeoTasks(web: { workspaceId: string; siteId: string }, contexto: JobContext, enqueue: EnqueueSync, orden: number, ahora: Date): Promise<SeoDailyResult> {
  const { logger } = contexto;
  const data = contexto.getData(web.workspaceId);
  const resultado: SeoDailyResult = { bloques: 0, fallidas: 0, escalonadas: 0 };
  // El día de las tareas es el de Madrid (como el de las posiciones): con una hora diaria de madrugada el día UTC sería el anterior.
  const dia = dayInZone(ahora, "web:Europe/Madrid");
  const tareas: TaskSource[] = ["crux"];
  try {
    if ((await data.seo.listKeywords(web.siteId)).some((k) => k.active)) tareas.unshift("seo_posiciones");
  } catch (error) {
    resultado.fallidas += 1;
    logger.error({ evento: "sync.diaria_fallida", espacio: web.workspaceId, siteId: web.siteId, fuente: "seo_posiciones", err: error }, "No se pudieron leer las palabras clave de la web");
  }
  // Competidores (lunes, solo si hay activos) y backlinks (día 1): cada lectura pagada se hace una vez por semana o mes.
  try {
    if (esLunesEnMadrid(ahora) && (await data.seoCompetitors.listActive(web.siteId)).length > 0) tareas.push("seo_competidores");
  } catch (error) {
    resultado.fallidas += 1;
    logger.error({ evento: "sync.diaria_fallida", espacio: web.workspaceId, siteId: web.siteId, fuente: "seo_competidores", err: error }, "No se pudieron leer los competidores de la web");
  }
  if (esPrimeroDeMesEnMadrid(ahora)) tareas.push("seo_backlinks");
  for (const fuente of tareas) {
    try {
      const registro = await data.syncJobs.create({ siteId: web.siteId, source: fuente, kind: "diaria", rangeFrom: dia, rangeTo: dia });
      await enqueue({ workspaceId: web.workspaceId, siteId: web.siteId, source: fuente, syncJobId: registro.id }, { startAfter: (orden + resultado.escalonadas) * SOURCE_STAGGER_SECONDS });
      resultado.bloques += 1;
      resultado.escalonadas += 1;
    } catch (error) {
      resultado.fallidas += 1;
      logger.error({ evento: "sync.diaria_fallida", espacio: web.workspaceId, siteId: web.siteId, fuente, err: error }, "No se pudo preparar la tarea diaria de SEO");
    }
  }
  try {
    await contexto.seo?.enqueueSearchConsole?.({ workspaceId: web.workspaceId, siteId: web.siteId, day: dia });
  } catch (error) {
    resultado.fallidas += 1;
    logger.error({ evento: "sync.diaria_fallida", espacio: web.workspaceId, siteId: web.siteId, fuente: "search_console_seo", err: error }, "No se pudo encolar la lectura de Search Console de SEO");
  }
  try {
    if ((await data.seo.getSiteSetting(web.siteId)).auditMode === "mensual") {
      const [ultima] = await data.seo.listAudits(web.siteId, 1);
      if (!ultima || ultima.requestedAt < madridMonthRange(ahora).desde) {
        try {
          await data.seo.requestAudit(web.siteId, null);
          logger.info({ evento: "seo.auditoria.mensual", espacio: web.workspaceId, siteId: web.siteId }, "Auditoría mensual solicitada");
        } catch (error) {
          if (!(error instanceof SeoAuditInProgressError)) throw error;
        }
      }
    }
  } catch (error) {
    resultado.fallidas += 1;
    logger.error({ evento: "sync.diaria_fallida", espacio: web.workspaceId, siteId: web.siteId, fuente: "seo_auditoria", err: error }, "No se pudo programar la auditoría mensual");
  }
  return resultado;
}
