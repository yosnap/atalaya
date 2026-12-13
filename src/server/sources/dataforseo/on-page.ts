import { z } from "zod";
import { createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import type { SpendPermit } from "../../connectors/spend-permit";
import { AmbiguousChargeError } from "../../seo/charge-outcome";
import { parseAuditPage, type AuditPage } from "../../seo/issues";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";

const BASE = "https://api.dataforseo.com/v3/on_page";
/** Páginas por petición de `pages` (cada respuesta tiene tope de tamaño). */
export const PAGES_PER_REQUEST = 100;

const summarySchema = z.looseObject({
  crawl_progress: z.string().optional(),
  crawl_status: z.looseObject({ pages_crawled: z.number().int().nonnegative().optional(), pages_in_queue: z.number().int().nonnegative().optional() }).optional(),
});
const readySchema = z.looseObject({ id: z.string(), tag: z.string().nullish() });
const pagesSchema = z.looseObject({ items: z.array(z.unknown()).nullish() });
const detalleSchema = z.looseObject({ items: z.array(z.unknown()).nullish(), search_after_token: z.string().nullish().catch(undefined) });

/** Filas por petición de `links` y `resources`; con `offset` por encima de este valor el proveedor exige `search_after_token`. */
export const DETALLE_POR_PETICION = 1000;
const OFFSET_MAXIMO = 20_000;

export type EndpointDetalle = "links" | "resources";
export interface LecturaDetalle {
  /** Elementos tal como llegan: quien los usa los valida (es texto de fuera). */
  items: unknown[];
  costUsd: number;
  /** La lectura se cortó por el tope y quedan filas sin leer. */
  truncada: boolean;
}

export interface AuditScope {
  workspaceId: string;
  siteId: string;
}

export interface CrawlSummary {
  finished: boolean;
  pagesCrawled: number;
}

/**
 * Cliente de DataForSEO On-Page. El dominio rastreado lo decide quien llama a partir de la web guardada
 * (nunca de texto del usuario). Todo sale por el requester con lista cerrada y con el interruptor del módulo SEO.
 */
export function createOnPageClient(deps: DataforseoDeps) {
  async function pedir(scope: AuditScope, peticion: { url: string; method: "GET" | "POST"; body?: unknown; spendPermit?: SpendPermit }) {
    const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
    const requester = createGuardedRequester({
      db: deps.db,
      module: "seo",
      transport: withReadAllowlist(deps.transport),
      getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
    });
    const respuesta = await requester(
      { workspaceId: scope.workspaceId, siteId: scope.siteId },
      {
        url: peticion.url,
        method: peticion.method,
        ...(peticion.body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(peticion.body) }),
        ...(peticion.spendPermit ? { spendPermit: peticion.spendPermit } : {}),
      },
    );
    return parseDataforseoResponse(respuesta);
  }

  return {
    /** Crea la tarea de rastreo. `tag` lleva el id de la auditoría para poder recuperarla si la respuesta se pierde. */
    async postTask(scope: AuditScope, tarea: { auditId: string; domain: string; maxPages: number; javascript: boolean }, spendPermit: SpendPermit): Promise<{ taskId: string; costUsd: number }> {
      const sobre = await pedir(scope, {
        url: `${BASE}/task_post`,
        method: "POST",
        spendPermit,
        body: [{ target: tarea.domain, max_crawl_pages: tarea.maxPages, tag: tarea.auditId, enable_javascript: tarea.javascript, load_resources: true, store_raw_html: false }],
      });
      const id = sobre.tasks[0]?.id;
      if (!id) throw new AmbiguousChargeError("DataForSEO no devolvió el identificador de la tarea de rastreo: la tarea pudo crearse y cobrarse.", 200);
      return { taskId: id, costUsd: sobre.cost };
    },

    /** Id de la tarea terminada cuyo `tag` es la auditoría, si DataForSEO ya la lista. */
    async findReadyTask(scope: AuditScope, auditId: string): Promise<string | undefined> {
      const sobre = await pedir(scope, { url: `${BASE}/tasks_ready`, method: "GET" });
      for (const tarea of sobre.tasks) {
        for (const crudo of tarea.result) {
          const listo = readySchema.safeParse(crudo);
          if (listo.success && listo.data.tag === auditId) return listo.data.id;
        }
      }
      return undefined;
    },

    async summary(scope: AuditScope, taskId: string): Promise<CrawlSummary> {
      const sobre = await pedir(scope, { url: `${BASE}/summary/${encodeURIComponent(taskId)}`, method: "GET" });
      const r = summarySchema.safeParse(sobre.tasks[0]?.result[0]);
      if (!r.success) return { finished: false, pagesCrawled: 0 };
      return { finished: r.data.crawl_progress === "finished", pagesCrawled: r.data.crawl_status?.pages_crawled ?? 0 };
    },

    /** Lee las páginas rastreadas por bloques hasta `maxPages`. Devuelve también el coste de las lecturas. */
    async readPages(scope: AuditScope, taskId: string, maxPages: number): Promise<{ pages: AuditPage[]; costUsd: number }> {
      const pages: AuditPage[] = [];
      let costUsd = 0;
      for (let offset = 0; offset < maxPages; offset += PAGES_PER_REQUEST) {
        const limit = Math.min(PAGES_PER_REQUEST, maxPages - offset);
        const sobre = await pedir(scope, { url: `${BASE}/pages`, method: "POST", body: [{ id: taskId, limit, offset }] });
        costUsd += sobre.cost;
        const r = pagesSchema.safeParse(sobre.tasks[0]?.result[0]);
        const items = r.success ? (r.data.items ?? []) : [];
        for (const item of items) {
          const pagina = parseAuditPage(item);
          if (pagina) pages.push(pagina);
        }
        if (items.length < limit) break;
      }
      return { pages: pages.slice(0, maxPages), costUsd };
    },

    /**
     * Lee enlaces o recursos de un rastreo en bloques de 1.000 hasta `max` filas: con `offset` mientras el proveedor lo admite y con
     * `search_after_token` a partir de 20.000. Los elementos se devuelven sin validar.
     */
    async readDetalle(scope: AuditScope, endpoint: EndpointDetalle, taskId: string, max: number): Promise<LecturaDetalle> {
      const items: unknown[] = [];
      let costUsd = 0;
      let offset = 0;
      let token: string | undefined;
      let truncada = false;
      while (items.length < max) {
        const limit = Math.min(DETALLE_POR_PETICION, max - items.length);
        const cuerpo = token ? { id: taskId, limit, search_after_token: token } : { id: taskId, limit, offset };
        const sobre = await pedir(scope, { url: `${BASE}/${endpoint}`, method: "POST", body: [cuerpo] });
        costUsd += sobre.cost;
        const r = detalleSchema.safeParse(sobre.tasks[0]?.result[0]);
        const lote = r.success ? (r.data.items ?? []) : [];
        items.push(...lote);
        if (lote.length < limit) return { items, costUsd, truncada };
        const siguiente = r.success ? (r.data.search_after_token ?? undefined) : undefined;
        offset += lote.length;
        if (token || offset >= OFFSET_MAXIMO) {
          if (!siguiente) {
            truncada = true;
            break;
          }
          token = siguiente;
        } else if (siguiente) {
          token = undefined;
        }
      }
      if (items.length >= max) truncada = true;
      return { items, costUsd, truncada };
    },
  };
}
