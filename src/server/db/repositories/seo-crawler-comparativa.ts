import { sql } from "drizzle-orm";
import type { Database } from "../connection";
import type { PuntoHistoricoUi } from "../../../shared/descripcion-general";
import type { ConteoRegla } from "../../seo/audit-compare";

const TOPE_HISTORICO = 30;

export interface LecturaComparativa {
  historico: PuntoHistoricoUi[];
  anteriorId: string | null;
  actual: ConteoRegla[];
  anterior: ConteoRegla[];
}

type Fila = Record<string, unknown>;

/**
 * Lectura de la comparativa entre rastreos: histórico de puntuación de las auditorías terminadas y recuentos por regla de la
 * auditoría elegida y de la terminada anterior, en dos consultas. Todo filtra por espacio y web.
 */
export function createComparativaReader(db: Database, workspaceId: string) {
  return {
    async leer(siteId: string, auditId: string): Promise<LecturaComparativa> {
      const r = await db.execute(sql`select id, finished_at, health_score, pages_crawled, max_pages, javascript from seo_audit
        where workspace_id = ${workspaceId} and site_id = ${siteId} and status = 'terminada'
        order by finished_at desc nulls last, id desc limit ${TOPE_HISTORICO}`);
      const filas = r.rows as Fila[];
      const historico = filas
        .map((x) => ({ id: String(x.id), finishedAt: x.finished_at ? new Date(String(x.finished_at)).toISOString() : null, healthScore: x.health_score === null ? null : Number(x.health_score), paginas: x.pages_crawled === null ? null : Number(x.pages_crawled), maxPaginas: x.max_pages === null ? null : Number(x.max_pages), javascript: x.javascript === null ? null : x.javascript === true }))
        .reverse();
      const posicion = filas.findIndex((x) => String(x.id) === auditId);
      const anteriorId = posicion >= 0 && filas[posicion + 1] ? String(filas[posicion + 1]!.id) : null;
      const ids = anteriorId ? [auditId, anteriorId] : [auditId];
      const c = await db.execute(sql`select audit_id, check_code, count from seo_audit_check_count
        where workspace_id = ${workspaceId} and site_id = ${siteId} and audit_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
      const actual: ConteoRegla[] = [];
      const anterior: ConteoRegla[] = [];
      for (const x of c.rows as Fila[]) (String(x.audit_id) === auditId ? actual : anterior).push({ checkCode: String(x.check_code), count: Number(x.count) });
      return { historico, anteriorId, actual, anterior };
    },
  };
}
