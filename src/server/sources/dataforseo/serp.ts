import { z } from "zod";
import { SEO_RANK_DEPTH, type SeoDevice } from "../../../shared/seo";
import type { SpendPermit } from "../../connectors/spend-permit";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { isModuleActive } from "../../db";
import { BudgetExceededError, DuplicateReservationError, FeatureDisabledError, type SeoBudget } from "../../seo/budget";
import { AmbiguousChargeError, isSafeRejection } from "../../seo/charge-outcome";
import { estimateRanksUsd } from "../../seo/prices";
import { getLogger } from "../../logger";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";

const SERP_URL = "https://api.dataforseo.com/v3/serp/google/organic/live/regular";
const MAX_RASGOS = 30;

const itemSchema = z.looseObject({
  type: z.string(),
  rank_group: z.number().int().optional(),
  domain: z.string().nullish(),
  url: z.string().nullish(),
});
const resultadoSchema = z.looseObject({ items: z.array(itemSchema).nullish() });

export interface SerpReading {
  /** Posición orgánica de la primera URL del dominio; nula si no aparece en el top 20. */
  position: number | null;
  url: string | null;
  /** Tipos de bloques de la SERP que no son resultados orgánicos (sin repetir). */
  serpFeatures: string[];
  costUsd: number;
}

const sinWww = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** El host es el dominio de la web o uno de sus subdominios (`www.` aparte). */
export function hostBelongsToDomain(host: string | null | undefined, domain: string): boolean {
  if (!host) return false;
  const h = sinWww(host);
  const d = sinWww(domain);
  return h === d || h.endsWith(`.${d}`);
}

function hostDe(item: { domain?: string | null; url?: string | null }): string | undefined {
  if (item.domain) return item.domain;
  try {
    return item.url ? new URL(item.url).hostname : undefined;
  } catch {
    return undefined;
  }
}

/** Interpreta la respuesta de una SERP: primera URL orgánica del dominio y rasgos de la página. El texto de fuera es dato. */
export function readSerp(items: z.infer<typeof itemSchema>[], dominio: string): Omit<SerpReading, "costUsd"> {
  const orgánicos = items.filter((i) => i.type === "organic").sort((a, b) => (a.rank_group ?? 1e9) - (b.rank_group ?? 1e9));
  const hallado = orgánicos.find((i) => hostBelongsToDomain(hostDe(i), dominio));
  const rasgos = [...new Set(items.map((i) => i.type).filter((t) => t !== "organic"))].slice(0, MAX_RASGOS);
  const posicion = hallado?.rank_group;
  return {
    position: posicion !== undefined && posicion >= 1 && posicion <= SEO_RANK_DEPTH ? posicion : null,
    url: hallado?.url ? hallado.url.slice(0, 2048) : null,
    serpFeatures: rasgos,
  };
}

export interface SerpKeyword {
  id: string;
  keyword: string;
  locationCode: number;
  languageCode: string;
  device: string;
}

/** Una llamada `live/regular` por palabra, con profundidad 20, y la lectura de su SERP. */
export function createSerpClient(deps: DataforseoDeps, budget: SeoBudget) {
  return {
    async readKeyword(scope: { workspaceId: string; siteId: string; domain: string }, palabra: SerpKeyword, date: string): Promise<SerpReading | "presupuesto_agotado" | "gasto_previo" | "funcion_apagada"> {
      const logger = deps.logger ?? getLogger();
      const referenceId = `${palabra.id}:${date}`;
      // Si una reserva de esta palabra y día quedó abierta o confirmada sin resultado, la llamada pudo cobrarse: no se repite.
      if (await budget.hasCommittedReference(referenceId)) {
        logger.warn({ evento: "seo.posiciones.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId, keywordId: palabra.id, date }, "Palabra sin lectura pero con gasto previo ese día: no se repite la llamada");
        return "gasto_previo";
      }
      if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
      const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
      let permiso: SpendPermit;
      try {
        permiso = await budget.reserveSpend({ siteId: scope.siteId, kind: "posiciones", feature: "posiciones", referenceId, estimatedUsd: estimateRanksUsd(1) });
      } catch (error) {
        if (error instanceof FeatureDisabledError) return "funcion_apagada";
        if (error instanceof BudgetExceededError) return "presupuesto_agotado";
        if (error instanceof DuplicateReservationError) return "gasto_previo";
        throw error;
      }
      const pedir = createGuardedRequester({
        db: deps.db,
        module: "seo",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
      });
      const confirmarAmbiguo = async (p: SpendPermit, coste: number) => {
        await budget.confirmSpend(p, coste).catch((e: unknown) => logger.error({ evento: "seo.posiciones.cobro_ambiguo", keywordId: palabra.id, date, causa: e instanceof Error ? e.name : "desconocida" }, "No se pudo confirmar el cobro ambiguo"));
      };
      const dispositivo: SeoDevice = palabra.device === "escritorio" ? "escritorio" : "movil";
      try {
        const respuesta = await pedir(
          { workspaceId: scope.workspaceId, siteId: scope.siteId },
          {
            url: SERP_URL,
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify([{ keyword: palabra.keyword, location_code: palabra.locationCode, language_code: palabra.languageCode, device: dispositivo === "movil" ? "mobile" : "desktop", depth: SEO_RANK_DEPTH }]),
            spendPermit: permiso,
          },
        );
        const sobre = parseDataforseoResponse(respuesta);
        const resultado = resultadoSchema.safeParse(sobre.tasks[0]?.result[0]);
        if (!resultado.success) {
          // Una SERP ilegible no es «fuera del top 20»: no se guarda ninguna fila y la llamada ya se cobró.
          logger.error({ evento: "seo.posiciones.serp_ilegible", workspaceId: scope.workspaceId, siteId: scope.siteId, keywordId: palabra.id, date, problemas: resultado.error.issues.map((i) => ({ ruta: i.path.join("."), codigo: i.code })) }, "SERP de DataForSEO ilegible: no se guarda la posición");
          await confirmarAmbiguo(permiso, sobre.cost);
          throw new AmbiguousChargeError("La SERP de DataForSEO no se pudo interpretar.", 200);
        }
        const lectura = { ...readSerp(resultado.data.items ?? [], scope.domain), costUsd: sobre.cost };
        await budget.confirmSpend(permiso, sobre.cost);
        return lectura;
      } catch (error) {
        if (isSafeRejection(error)) {
          // Rechazo seguro: no hubo cobro y se libera. Si ya se había confirmado, no hay nada que liberar.
          await budget.releaseSpend(permiso).catch(() => undefined);
        } else if (!(error instanceof AmbiguousChargeError)) {
          // Fallo ambiguo (timeout, corte, 5xx, 200 ilegible): la llamada pudo cobrarse. La reserva sigue viva con el estimado hasta conciliarla.
          logger.error({ evento: "seo.posiciones.cobro_ambiguo", workspaceId: scope.workspaceId, siteId: scope.siteId, keywordId: palabra.id, date, estimadoUsd: permiso.estimatedUsd, causa: error instanceof Error ? error.name : "desconocida" }, "Posiciones: fallo tras enviar la petición, la reserva se mantiene hasta conciliarla");
        }
        throw error;
      }
    },
  };
}
