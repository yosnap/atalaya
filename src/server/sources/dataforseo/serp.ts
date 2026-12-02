import { z } from "zod";
import { SEO_RANK_DEPTH, type SeoDevice } from "../../../shared/seo";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { isModuleActive } from "../../db";
import { BudgetExceededError, type SeoBudget } from "../../seo/budget";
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
    async readKeyword(scope: { workspaceId: string; siteId: string; domain: string }, palabra: SerpKeyword, date: string): Promise<SerpReading | "presupuesto_agotado" | "gasto_previo"> {
      const logger = deps.logger ?? getLogger();
      const referenceId = `${palabra.id}:${date}`;
      // Si una reserva de esta palabra y día quedó abierta o confirmada sin resultado, la llamada pudo cobrarse: no se repite.
      if (await budget.hasCommittedReference(referenceId)) {
        logger.warn({ evento: "seo.posiciones.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId, keywordId: palabra.id, date }, "Palabra sin lectura pero con gasto previo ese día: no se repite la llamada");
        return "gasto_previo";
      }
      if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
      const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
      let permiso;
      try {
        permiso = await budget.reserveSpend({ siteId: scope.siteId, kind: "posiciones", referenceId, estimatedUsd: estimateRanksUsd(1) });
      } catch (error) {
        if (error instanceof BudgetExceededError) return "presupuesto_agotado";
        throw error;
      }
      const pedir = createGuardedRequester({
        db: deps.db,
        module: "seo",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
      });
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
        const lectura = { ...readSerp(resultado.success ? (resultado.data.items ?? []) : [], scope.domain), costUsd: sobre.cost };
        await budget.confirmSpend(permiso, sobre.cost);
        return lectura;
      } catch (error) {
        // La llamada falló antes de leer un cobro: se libera la reserva. Si ya se había confirmado, no hay nada que liberar.
        await budget.releaseSpend(permiso).catch(() => undefined);
        throw error;
      }
    },
  };
}
