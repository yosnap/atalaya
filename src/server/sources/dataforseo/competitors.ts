import { createHash } from "node:crypto";
import { z } from "zod";
import { SEO_BACKLINKS_TOP_LIMIT, SEO_COMPETITOR_RANK_LIMIT, SEO_DEFAULT_LANGUAGE_CODE, SEO_DEFAULT_LOCATION_CODE } from "../../../shared/seo";
import type { SpendPermit } from "../../connectors/spend-permit";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { isModuleActive } from "../../db";
import { DuplicateReservationError, type SeoBudget } from "../../seo/budget";
import { isSafeRejection } from "../../seo/charge-outcome";
import { estimateBacklinksCallUsd, estimateCompetitorUsd } from "../../seo/prices";
import { getLogger } from "../../logger";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";
import { competenciaNumerica } from "./labs";

const RANKED_URL = "https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live";
const BACKLINKS_RESUMEN_URL = "https://api.dataforseo.com/v3/backlinks/summary/live";
const BACKLINKS_DOMINIOS_URL = "https://api.dataforseo.com/v3/backlinks/referring_domains/live";

/** Referencia de gasto de un competidor: una por competidor y semana ISO (un reintento no paga dos veces). */
export function referenciaCompetidor(competidorId: string, semana: string): string {
  return `comp:${competidorId}:${semana}`;
}

/** Referencia de gasto de la lectura mensual de backlinks de una web, por mes de Madrid (AAAA-MM). */
export function referenciaBacklinks(siteId: string, mes: string): string {
  return `bkl:${siteId}:${mes}`;
}

/** Hash corto estable de un texto, para identificar sin volcar el dato en logs. */
export function huella(texto: string): string {
  return createHash("sha256").update(texto).digest("hex").slice(0, 12);
}

const keywordInfoSchema = z.looseObject({
  search_volume: z.number().int().nonnegative().nullish(),
  competition: z.union([z.number(), z.string()]).nullish(),
  cpc: z.number().nonnegative().nullish(),
});
/** Ítem de https://docs.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live/ */
const itemRankedSchema = z.looseObject({
  keyword_data: z
    .looseObject({
      keyword: z.string().nullish(),
      keyword_info: keywordInfoSchema.nullish(),
      keyword_properties: z.looseObject({ keyword_difficulty: z.number().nullish() }).nullish(),
    })
    .nullish(),
  /** Posición real del competidor: `rank_group` es la posición dentro de los resultados orgánicos (los empates son válidos). */
  ranked_serp_element: z.looseObject({ serp_item: z.looseObject({ rank_group: z.number().nullish() }).nullish() }).nullish(),
});
const resultadoItemsSchema = z.looseObject({ items: z.array(z.unknown()).nullish() });

export interface FilaCompetidor {
  keyword: string;
  position: number;
  volume: number | null;
  competition: number | null;
  cpc: number | null;
  keywordDifficulty: number | null;
}

export interface ResultadoCompetidor {
  filas: FilaCompetidor[];
  costeUsd: number;
}

const enteroONulo = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** Lectura de ranked_keywords normalizada: ≤ 100 filas únicas con su `rank_group`; un ítem sin posición se descarta. */
export function filasDeCompetidor(result: unknown[], log: ReturnType<typeof getLogger>): FilaCompetidor[] {
  const crudos = result.flatMap((r) => resultadoItemsSchema.safeParse(r).data?.items ?? []);
  const vistas = new Set<string>();
  const filas: FilaCompetidor[] = [];
  for (const crudo of crudos) {
    const p = itemRankedSchema.safeParse(crudo);
    const datos = p.success ? p.data.keyword_data : null;
    const keyword = typeof datos?.keyword === "string" ? datos.keyword.trim().slice(0, 200) : "";
    if (keyword.length === 0 || /[\r\n]/.test(keyword)) {
      log.debug({ evento: "seo.competidores.item_ilegible" }, "Ítem de competidor sin keyword utilizable: se descarta");
      continue;
    }
    const rank = p.success ? p.data.ranked_serp_element?.serp_item?.rank_group : undefined;
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1) {
      log.debug({ evento: "seo.competidores.item_sin_posicion" }, "Ítem de competidor sin posición (rank_group): se descarta");
      continue;
    }
    const clave = keyword.toLowerCase();
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    const kd = enteroONulo(datos?.keyword_properties?.keyword_difficulty);
    filas.push({
      keyword,
      position: rank,
      volume: enteroONulo(datos?.keyword_info?.search_volume),
      competition: competenciaNumerica(datos?.keyword_info?.competition),
      cpc: typeof datos?.keyword_info?.cpc === "number" ? datos.keyword_info.cpc : null,
      keywordDifficulty: kd !== null && kd <= 100 ? kd : null,
    });
    if (filas.length >= SEO_COMPETITOR_RANK_LIMIT) break;
  }
  return filas;
}

const resumenSchema = z.looseObject({
  backlinks: z.number().nonnegative().nullish(),
  referring_domains: z.number().nonnegative().nullish(),
  referring_pages: z.number().nonnegative().nullish(),
  broken_backlinks: z.number().nonnegative().nullish(),
  rank: z.number().nonnegative().nullish(),
});
const dominioSchema = z.looseObject({
  domain: z.string().nullish(),
  rank: z.number().nonnegative().nullish(),
  backlinks: z.number().nonnegative().nullish(),
  backlinks_spam_score: z.number().nullish(),
  first_seen: z.string().nullish(),
});

export interface DominioReferente {
  domain: string;
  rank: number | null;
  backlinks: number;
  spamScore: number | null;
  firstSeen: Date | null;
}

export interface ResumenBacklinks {
  backlinks: number;
  referringDomains: number;
  referringPages: number | null;
  brokenBacklinks: number | null;
  rank: number | null;
}

export interface ResultadoBacklinks {
  resumen: ResumenBacklinks;
  dominios: DominioReferente[];
  /** Falso si la lista de dominios no se pudo obtener (rechazo seguro o reserva previa): la pantalla no dice «sin dominios». */
  dominiosCompletos: boolean;
  costeUsd: number;
}

const parciales = new WeakMap<object, ResultadoBacklinks>();
/**
 * Resumen ya pagado y confirmado cuando la tarea de dominios falla de forma no segura (presupuesto o fallo ambiguo).
 * El error original se propaga intacto; quien lo captura puede guardar este resultado parcial para no perder el gasto.
 */
export function backlinksParcial(error: unknown): ResultadoBacklinks | null {
  return typeof error === "object" && error !== null ? (parciales.get(error) ?? null) : null;
}

/** Fecha de DataForSEO («2021-10-16 16:46:16 +00:00») a Date, o nulo si no se entiende. */
function fechaDeDataforseo(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const iso = valor.replace(" ", "T").replace(" +00:00", "Z").replace(" ", "");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

type Dependencias = DataforseoDeps;

/** Reserva, llama y confirma una tarea de pago. El rechazo seguro libera la reserva; el fallo ambiguo la deja viva. */
async function tareaConGasto<T>(
  deps: Dependencias,
  budget: SeoBudget,
  scope: { workspaceId: string; siteId: string },
  tarea: { kind: "competidores" | "backlinks"; referenciaId: string; estimatedUsd: number; url: string; cuerpo: unknown; evento: string; leer: (result: unknown[]) => T },
  pedir: ReturnType<typeof createGuardedRequester>,
): Promise<{ valor: T; cost: number }> {
  const logger = deps.logger ?? getLogger();
  const permiso: SpendPermit = await budget.reserveSpend({ siteId: scope.siteId, kind: tarea.kind, feature: tarea.kind, referenceId: tarea.referenciaId, estimatedUsd: tarea.estimatedUsd });
  let confirmado = false;
  try {
    const respuesta = await pedir(scope, { url: tarea.url, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify([tarea.cuerpo]), spendPermit: permiso });
    const sobre = parseDataforseoResponse(respuesta);
    // El coste real se confirma antes de interpretar el resultado: una respuesta pagada que no se entiende no deja una reserva viva.
    await budget.confirmSpend(permiso, sobre.cost);
    confirmado = true;
    const valor = tarea.leer(sobre.tasks[0]?.result ?? []);
    return { valor, cost: sobre.cost };
  } catch (error) {
    if (confirmado) {
      logger.error({ evento: `${tarea.evento}.pagado_sin_guardar`, workspaceId: scope.workspaceId, siteId: scope.siteId, referenciaId: tarea.referenciaId, causa: error instanceof Error ? error.name : "desconocida" }, "Respuesta pagada que no se pudo interpretar: el gasto está confirmado y el dato no se guardó");
    } else if (isSafeRejection(error)) {
      await budget.releaseSpend(permiso).catch(() => undefined);
    } else {
      logger.error({ evento: `${tarea.evento}.cobro_ambiguo`, workspaceId: scope.workspaceId, siteId: scope.siteId, referenciaId: tarea.referenciaId, estimadoUsd: permiso.estimatedUsd, causa: error instanceof Error ? error.name : "desconocida" }, "Fallo tras enviar la petición: la reserva se mantiene hasta conciliarla");
    }
    throw error;
  }
}

async function preparar(deps: Dependencias, scope: { workspaceId: string; siteId: string }) {
  if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
  const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
  return createGuardedRequester({
    db: deps.db,
    module: "seo",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
  });
}

/**
 * Clientes de DataForSEO del módulo de competidores y backlinks. Solo los invoca el trabajador o el panel
 * autenticado: ninguna clave de API llega aquí. Sin módulo SEO activo no hay ninguna petición.
 */
export function createCompetitorsClient(deps: Dependencias, budget: SeoBudget) {
  const logger = deps.logger ?? getLogger();
  return {
    /**
     * Top de palabras de un competidor para la semana ISO `semana`. `DuplicateReservationError` si esa semana ya
     * se pidió o está en curso (no se repite el gasto); `BudgetExceededError` si no cabe en el presupuesto.
     */
    async rastrearCompetidor(scope: { workspaceId: string; siteId: string }, competidor: { id: string; domain: string }, semana: string): Promise<ResultadoCompetidor> {
      const referenciaId = referenciaCompetidor(competidor.id, semana);
      if (await budget.hasCommittedReference(referenciaId)) {
        logger.warn({ evento: "seo.competidores.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId, competidorId: competidor.id }, "Competidor ya leído o en curso esta semana: no se repite la llamada");
        throw new DuplicateReservationError(referenciaId);
      }
      const pedir = await preparar(deps, scope);
      const cuerpo = {
        target: competidor.domain,
        location_code: SEO_DEFAULT_LOCATION_CODE,
        language_code: SEO_DEFAULT_LANGUAGE_CODE,
        limit: SEO_COMPETITOR_RANK_LIMIT,
        order_by: ["ranked_serp_element.serp_item.rank_group,asc", "keyword_data.keyword_info.search_volume,desc"],
      };
      const r = await tareaConGasto(deps, budget, scope, { kind: "competidores", referenciaId, estimatedUsd: estimateCompetitorUsd(SEO_COMPETITOR_RANK_LIMIT), url: RANKED_URL, cuerpo, evento: "seo.competidores", leer: (res) => filasDeCompetidor(res, logger) }, pedir);
      if (r.valor.length === 0) logger.warn({ evento: "seo.competidores.sin_filas", workspaceId: scope.workspaceId, siteId: scope.siteId, competidorId: competidor.id, costeUsd: r.cost }, "La lectura se pagó pero no devolvió palabras: se da por terminada");
      return { filas: r.valor, costeUsd: r.cost };
    },

    /**
     * Lectura mensual de backlinks: resumen y los `SEO_BACKLINKS_TOP_LIMIT` dominios de más autoridad.
     * Dos tareas, cada una con su reserva (`bkl:{web}:{mes}` y `bkl:{web}:{mes}:dom`).
     */
    async leerBacklinks(scope: { workspaceId: string; siteId: string }, dominio: string, mes: string): Promise<ResultadoBacklinks> {
      const refResumen = referenciaBacklinks(scope.siteId, mes);
      const refDominios = `${refResumen}:dom`;
      if (await budget.hasCommittedReference(refResumen)) {
        logger.warn({ evento: "seo.backlinks.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId }, "Backlinks ya leídos o en curso este mes: no se repite la llamada");
        throw new DuplicateReservationError(refResumen);
      }
      const pedir = await preparar(deps, scope);
      const base = { target: dominio, include_subdomains: true, exclude_internal_backlinks: true };
      const resumen = await tareaConGasto(
        deps,
        budget,
        scope,
        {
          kind: "backlinks",
          referenciaId: refResumen,
          estimatedUsd: estimateBacklinksCallUsd(1),
          url: BACKLINKS_RESUMEN_URL,
          cuerpo: base,
          evento: "seo.backlinks",
          leer: (res): ResumenBacklinks => {
            const p = resumenSchema.safeParse(res[0]);
            if (!p.success) throw new Error("Resumen de backlinks ilegible");
            return {
              backlinks: Math.round(p.data.backlinks ?? 0),
              referringDomains: Math.round(p.data.referring_domains ?? 0),
              referringPages: p.data.referring_pages == null ? null : Math.round(p.data.referring_pages),
              brokenBacklinks: p.data.broken_backlinks == null ? null : Math.round(p.data.broken_backlinks),
              rank: p.data.rank == null ? null : Math.round(p.data.rank),
            };
          },
        },
        pedir,
      );
      const pedirDominios = () =>
        tareaConGasto(
        deps,
        budget,
        scope,
        {
          kind: "backlinks",
          referenciaId: refDominios,
          estimatedUsd: estimateBacklinksCallUsd(SEO_BACKLINKS_TOP_LIMIT),
          url: BACKLINKS_DOMINIOS_URL,
          cuerpo: { ...base, limit: SEO_BACKLINKS_TOP_LIMIT, order_by: ["rank,desc"] },
          evento: "seo.backlinks",
          leer: (res): DominioReferente[] => {
            const vistos = new Set<string>();
            const filas: DominioReferente[] = [];
            for (const crudo of res.flatMap((r) => resultadoItemsSchema.safeParse(r).data?.items ?? [])) {
              const p = dominioSchema.safeParse(crudo);
              const d = p.success && typeof p.data.domain === "string" ? p.data.domain.trim().toLowerCase() : "";
              if (!p.success || d.length === 0 || d.length > 253 || /[\r\n]/.test(d) || vistos.has(d)) continue;
              vistos.add(d);
              const spam = p.data.backlinks_spam_score;
              filas.push({
                domain: d,
                rank: p.data.rank == null ? null : Math.round(p.data.rank),
                backlinks: Math.round(p.data.backlinks ?? 0),
                spamScore: typeof spam === "number" && spam >= 0 && spam <= 100 ? Math.round(spam) : null,
                firstSeen: fechaDeDataforseo(p.data.first_seen),
              });
              if (filas.length >= SEO_BACKLINKS_TOP_LIMIT) break;
            }
            return filas;
          },
        },
        pedir,
      );
      const parcial = (dominios: DominioReferente[], completos: boolean, coste: number): ResultadoBacklinks => ({ resumen: resumen.valor, dominios, dominiosCompletos: completos, costeUsd: resumen.cost + coste });
      // Los dominios ya se pidieron (pagados o en curso) y no se repiten: se guarda solo el resumen y se marca incompleto.
      if (await budget.hasCommittedReference(refDominios)) {
        logger.warn({ evento: "seo.backlinks.dominios_gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId }, "Dominios de este mes ya pedidos o en curso: no se repite la llamada");
        return parcial([], false, 0);
      }
      try {
        const d = await pedirDominios();
        return parcial(d.valor, true, d.cost);
      } catch (error) {
        if (isSafeRejection(error)) {
          // Rechazo seguro (la reserva ya se liberó): el resumen pagado se conserva y la lista queda marcada como no obtenida.
          logger.warn({ evento: "seo.backlinks.dominios_fallidos", workspaceId: scope.workspaceId, siteId: scope.siteId, causa: error instanceof Error ? error.name : "desconocida" }, "Dominios referentes no obtenidos: se guarda solo el resumen");
          return parcial([], false, 0);
        }
        if (typeof error === "object" && error !== null) parciales.set(error, parcial([], false, 0));
        throw error;
      }
    },
  };
}
