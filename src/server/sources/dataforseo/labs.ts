import { createHash } from "node:crypto";
import { z } from "zod";
import { SEO_DEFAULT_LANGUAGE_CODE, SEO_DEFAULT_LOCATION_CODE, normalizeKeyword } from "../../../shared/seo";
import type { SpendPermit } from "../../connectors/spend-permit";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { isModuleActive } from "../../db";
import { BudgetExceededError, DuplicateReservationError, type SeoBudget } from "../../seo/budget";
import { isSafeRejection } from "../../seo/charge-outcome";
import { estimateLabsCallUsd, estimateSearchVolumeUsd } from "../../seo/prices";
import { getLogger } from "../../logger";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";

const SUGERENCIAS_URL = "https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_suggestions/live";
const RELACIONADAS_URL = "https://api.dataforseo.com/v3/dataforseo_labs/google/keywords_for_keywords/live";
const VOLUMEN_URL = "https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live";

/**
 * Ítems por llamada Labs que se asumen al reservar: las llamadas en vivo devuelven hasta miles de ítems
 * y el precio es por ítem. Es solo la reserva; al confirmar se ajusta al coste real cobrado por DataForSEO.
 */
export const INVESTIGACION_ITEMS_EST = 250;
/** Candidatos que entran en la llamada de volumen y filas que se guardan por investigación. */
export const INVESTIGACION_CANDIDATOS_MAX = 200;

const fuenteSugerencias = "labs.keyword_suggestions";
const fuenteRelacionadas = "labs.keywords_for_keywords";
const fuenteVolumen = "keywords_data.search_volume";

const itemSchema = z.looseObject({
  keyword: z.string().nullish(),
  search_volume: z.number().int().nonnegative().nullish(),
  /** DataForSEO puede dar la competencia como número 0–1 o como texto («LOW», «MEDIUM»…); solo se guarda la numérica. */
  competition: z.union([z.number(), z.string()]).nullish(),
  cpc: z.number().nonnegative().nullish(),
});

/** La competencia solo se guarda como número en 0–1; cualquier otro valor (texto, fuera de rango) queda nulo. */
export function competenciaNumerica(valor: unknown): number | null {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > 1) return null;
  return valor;
}

/**
 * Referencia de la reserva de gasto de una investigación: por (web, semilla normalizada, día de Madrid y parte).
 * Un doble clic, un reintento o una segunda pasada con la misma semilla el mismo día no pagan dos veces:
 * la segunda choca con la reserva viva (`DuplicateReservationError`) o con la confirmada (`gasto_previo`).
 */
export function referenciaInvestigacion(siteId: string, semillaNormalizada: string, fecha: string, parte: "sug" | "rel" | "vol"): string {
  const hash = createHash("sha256").update(semillaNormalizada).digest("hex").slice(0, 16);
  return `inv:${siteId}:${hash}:${fecha}:${parte}`;
}

export interface FilaInvestigada {
  keyword: string;
  volume: number | null;
  competition: number | null;
  cpc: number | null;
  source: string;
}

export interface ResultadoInvestigacion {
  filas: FilaInvestigada[];
  /** Coste real sumado de las llamadas hechas. */
  costeUsd: number;
}

type Item = z.infer<typeof itemSchema>;

/** Filas de una tarea en vivo: se descartan las que no traen keyword; el resto se conserva tal cual. */
function filasDeTarea(result: unknown[], log: ReturnType<typeof getLogger>): Item[] {
  const filas: Item[] = [];
  for (const crudo of result) {
    const parsed = itemSchema.safeParse(crudo);
    if (parsed.success && typeof parsed.data.keyword === "string" && parsed.data.keyword.trim().length > 0) filas.push(parsed.data);
    else log.debug({ evento: "seo.investigacion.item_ilegible" }, "Ítem de investigación sin keyword utilizable: se descarta");
  }
  return filas;
}

/** Rellena los huecos de `viejo` con los valores no nulos de `nuevo`, sin pisar lo que ya se tenía. */
function rellenar(viejo: Pick<FilaInvestigada, "volume" | "competition" | "cpc">, nuevo: Pick<FilaInvestigada, "volume" | "competition" | "cpc">): Pick<FilaInvestigada, "volume" | "competition" | "cpc"> {
  return {
    volume: viejo.volume ?? nuevo.volume,
    competition: viejo.competition ?? nuevo.competition,
    cpc: viejo.cpc ?? nuevo.cpc,
  };
}

/**
 * Investigación de palabras clave con DataForSEO (tramo B de la fase 7): sugerencias y palabras
 * relacionadas de Labs más volumen, competencia y CPC de Keywords Data. Tres llamadas, cada una con
 * su reserva de gasto y su referenciaDeterminista; los rechazos seguros de las dos llamadas secundarias
 * no abortan la investigación (se continúa con lo obtenido), y un fallo ambiguo aborta sin guardar.
 */
export function createLabsClient(deps: DataforseoDeps, budget: SeoBudget) {
  return {
    /**
     * Investiga una semilla. Lanza `BudgetExceededError` si no cabe en el presupuesto y
     * `DuplicateReservationError` si esa semilla ya se investigó o se está investigando hoy.
     */
    async investigar(scope: { workspaceId: string; siteId: string }, semillaNormalizada: string, fecha: string): Promise<ResultadoInvestigacion> {
      const logger = deps.logger ?? getLogger();
      const referencia = {
        sug: referenciaInvestigacion(scope.siteId, semillaNormalizada, fecha, "sug"),
        rel: referenciaInvestigacion(scope.siteId, semillaNormalizada, fecha, "rel"),
        vol: referenciaInvestigacion(scope.siteId, semillaNormalizada, fecha, "vol"),
      };
      // Una pasada de hoy con esta semilla ya quedó reservada o cobrada: no se repite el gasto.
      if (await budget.hasCommittedReference(referencia.sug)) {
        logger.warn({ evento: "seo.investigacion.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId }, "Semilla ya investigada o en curso hoy: no se repite la llamada");
        throw new DuplicateReservationError(referencia.sug);
      }
      if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
      const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
      const pedir = createGuardedRequester({
        db: deps.db,
        module: "seo",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
      });

      /** Una llamada Labs/Keywords Data: reserva, llama, confirma con el coste real. El rechazo seguro libera y relanza. */
      async function llamar(url: string, referenciaId: string, estimatedUsd: number, cuerpo: unknown): Promise<{ filas: Item[]; cost: number }> {
        let permiso: SpendPermit;
        try {
          permiso = await budget.reserveSpend({ siteId: scope.siteId, kind: "investigacion", referenceId: referenciaId, estimatedUsd });
        } catch (error) {
          if (error instanceof BudgetExceededError || error instanceof DuplicateReservationError) throw error;
          throw error;
        }
        try {
          const respuesta = await pedir(
            { workspaceId: scope.workspaceId, siteId: scope.siteId },
            {
              url,
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify([cuerpo]),
              spendPermit: permiso,
            },
          );
          const sobre = parseDataforseoResponse(respuesta);
          const filas = filasDeTarea(sobre.tasks[0]?.result ?? [], logger);
          await budget.confirmSpend(permiso, sobre.cost);
          return { filas, cost: sobre.cost };
        } catch (error) {
          if (isSafeRejection(error)) {
            // Rechazo seguro: no hubo cobro y se libera la reserva.
            await budget.releaseSpend(permiso).catch(() => undefined);
          } else {
            // Fallo ambiguo (timeout, corte, 5xx): la llamada pudo cobrarse; la reserva sigue viva hasta conciliarla.
            logger.error({ evento: "seo.investigacion.cobro_ambiguo", workspaceId: scope.workspaceId, siteId: scope.siteId, referenciaId, estimadoUsd: permiso.estimatedUsd, causa: error instanceof Error ? error.name : "desconocida" }, "Investigación: fallo tras enviar la petición, la reserva se mantiene hasta conciliarla");
          }
          throw error;
        }
      }

      const base = { location_code: SEO_DEFAULT_LOCATION_CODE, language_code: SEO_DEFAULT_LANGUAGE_CODE };
      let costeUsd = 0;
      // Las sugerencias son la base: si fallan de forma segura no hay candidatos y la investigación aborta.
      const sugerencias = await llamar(SUGERENCIAS_URL, referencia.sug, estimateLabsCallUsd(INVESTIGACION_ITEMS_EST), { keyword: semillaNormalizada, ...base });
      costeUsd += sugerencias.cost;
      // Las relacionadas y el volumen son complementos: un rechazo seguro en ellos no aborta la pasada.
      let relacionadas: Item[] = [];
      try {
        const rel = await llamar(RELACIONADAS_URL, referencia.rel, estimateLabsCallUsd(INVESTIGACION_ITEMS_EST), { keyword: semillaNormalizada, ...base });
        relacionadas = rel.filas;
        costeUsd += rel.cost;
      } catch (error) {
        if (!isSafeRejection(error)) throw error;
        logger.warn({ evento: "seo.investigacion.relacionadas_rechazadas", workspaceId: scope.workspaceId, siteId: scope.siteId, causa: error instanceof Error ? error.name : "desconocida" }, "Palabras relacionadas rechazadas por DataForSEO: se continúa solo con sugerencias");
      }

      const porClave = new Map<string, FilaInvestigada>();
      const anyadir = (item: Item, fuente: string) => {
        const clave = normalizeKeyword(item.keyword!);
        if (!clave) return;
        const metricas = { volume: item.search_volume ?? null, competition: competenciaNumerica(item.competition), cpc: item.cpc ?? null };
        const actual = porClave.get(clave);
        if (actual) {
          porClave.set(clave, { ...actual, ...rellenar({ volume: actual.volume, competition: actual.competition, cpc: actual.cpc }, metricas) });
          return;
        }
        porClave.set(clave, { keyword: item.keyword!.trim().slice(0, 200), ...metricas, source: fuente });
      };
      for (const item of sugerencias.filas) anyadir(item, fuenteSugerencias);
      for (const item of relacionadas) anyadir(item, fuenteRelacionadas);

      // Volumen, competencia y CPC de Keywords Data para los candidatos (hasta 200, en orden de relevancia).
      const candidatos = [...porClave.keys()].slice(0, INVESTIGACION_CANDIDATOS_MAX);
      let filasVolumen: Item[] = [];
      if (candidatos.length > 0) {
        try {
          const volumen = await llamar(VOLUMEN_URL, referencia.vol, estimateSearchVolumeUsd(), { keyword_list: candidatos, ...base });
          filasVolumen = volumen.filas;
          costeUsd += volumen.cost;
        } catch (error) {
          if (!isSafeRejection(error)) throw error;
          logger.warn({ evento: "seo.investigacion.volumen_rechazado", workspaceId: scope.workspaceId, siteId: scope.siteId, causa: error instanceof Error ? error.name : "desconocida" }, "Volumen rechazado por DataForSEO: se continúa sin métricas de volumen");
        }
      }
      for (const item of filasVolumen) {
        const clave = normalizeKeyword(item.keyword ?? "");
        if (!clave) continue;
        const actual = porClave.get(clave);
        if (!actual) continue;
        // Las métricas de Keywords Data mandan sobre las de Labs: se pisan y la fuente pasa a la que las dio.
        porClave.set(clave, {
          ...actual,
          volume: item.search_volume ?? actual.volume,
          competition: competenciaNumerica(item.competition) ?? actual.competition,
          cpc: item.cpc ?? actual.cpc,
          source: fuenteVolumen,
        });
      }
      return { filas: [...porClave.values()].slice(0, INVESTIGACION_CANDIDATOS_MAX), costeUsd };
    },
  };
}