import { createHash } from "node:crypto";
import { z } from "zod";
import { SEO_DEFAULT_LANGUAGE_CODE, SEO_DEFAULT_LOCATION_CODE } from "../../../shared/seo";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { isModuleActive } from "../../db";
import { DuplicateReservationError, type SeoBudget } from "../../seo/budget";
import { isSafeRejection } from "../../seo/charge-outcome";
import { estimateLabsCallUsd } from "../../seo/prices";
import { getLogger } from "../../logger";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";
import { competenciaNumerica } from "./labs";

const OVERVIEW_URL = "https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_overview/live";
/** Consultas máximas por pulsación de «Enriquecer». */
export const ENRIQUECER_LOTE_MAX = 100;
export const ENRIQUECER_PAIS = "es";

const itemSchema = z.looseObject({
  keyword: z.string().nullish(),
  keyword_info: z.looseObject({ search_volume: z.number().int().nonnegative().nullish(), cpc: z.number().nonnegative().nullish(), competition: z.union([z.number(), z.string()]).nullish() }).nullish(),
  keyword_properties: z.looseObject({ keyword_difficulty: z.number().min(0).max(100).nullish() }).nullish(),
  search_intent_info: z.looseObject({ main_intent: z.string().nullish() }).nullish(),
});
const resultadoSchema = z.looseObject({ items: z.array(z.unknown()).nullish() });

export interface ConsultaEnriquecida {
  keyword: string;
  volume: number | null;
  cpc: number | null;
  keywordDifficulty: number | null;
  competition: number | null;
  intent: string | null;
}

/** Referencia determinista del lote: web, consultas ordenadas y día. Un doble clic no paga dos veces. */
export function referenciaEnriquecimiento(siteId: string, consultas: readonly string[], fecha: string): string {
  const hash = createHash("sha256").update([...consultas].sort().join("\n")).digest("hex").slice(0, 16);
  return `enr:${siteId}:${hash}:${fecha}`;
}

/** Interpreta la respuesta de `keyword_overview`; descarta los ítems sin palabra. */
export function consultasDeOverview(result: unknown[]): ConsultaEnriquecida[] {
  const salida: ConsultaEnriquecida[] = [];
  for (const r of result) {
    for (const crudo of resultadoSchema.safeParse(r).data?.items ?? []) {
      const p = itemSchema.safeParse(crudo);
      if (!p.success || typeof p.data.keyword !== "string" || p.data.keyword.trim() === "") continue;
      const info = p.data.keyword_info;
      salida.push({
        keyword: p.data.keyword.trim().toLocaleLowerCase("es"),
        volume: info?.search_volume ?? null,
        cpc: info?.cpc ?? null,
        keywordDifficulty: p.data.keyword_properties?.keyword_difficulty != null ? Math.round(p.data.keyword_properties.keyword_difficulty) : null,
        competition: competenciaNumerica(info?.competition),
        intent: p.data.search_intent_info?.main_intent ?? null,
      });
    }
  }
  return salida;
}

/**
 * Enriquecimiento de consultas de Search Console con DataForSEO (volumen, CPC, dificultad, competencia e intención).
 * Una sola tarea de Labs `keyword_overview` por lote, con reserva de gasto y confirmación con el coste real. Solo se
 * llama desde la acción «Enriquecer» del panel: nada de lo que carga o filtra la pantalla llega aquí.
 */
export function createEnriquecedor(deps: DataforseoDeps, budget: SeoBudget) {
  return {
    async enriquecer(scope: { workspaceId: string; siteId: string }, consultas: readonly string[], fecha: string): Promise<{ filas: ConsultaEnriquecida[]; costeUsd: number }> {
      const logger = deps.logger ?? getLogger();
      const lote = [...new Set(consultas.map((c) => c.trim().toLocaleLowerCase("es")).filter((c) => c.length > 0 && c.length <= 200))].slice(0, ENRIQUECER_LOTE_MAX);
      if (lote.length === 0) return { filas: [], costeUsd: 0 };
      const referencia = referenciaEnriquecimiento(scope.siteId, lote, fecha);
      if (await budget.hasCommittedReference(referencia)) {
        logger.warn({ evento: "seo.enriquecer.gasto_previo", workspaceId: scope.workspaceId, siteId: scope.siteId }, "Lote ya enriquecido o en curso hoy: no se repite la llamada");
        throw new DuplicateReservationError(referencia);
      }
      if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
      const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
      const pedir = createGuardedRequester({
        db: deps.db,
        module: "seo",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
      });
      const permiso = await budget.reserveSpend({ siteId: scope.siteId, kind: "investigacion", feature: "enriquecimiento", referenceId: referencia, estimatedUsd: estimateLabsCallUsd(lote.length) });
      try {
        const respuesta = await pedir(
          { workspaceId: scope.workspaceId, siteId: scope.siteId },
          {
            url: OVERVIEW_URL,
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify([{ keywords: lote, location_code: SEO_DEFAULT_LOCATION_CODE, language_code: SEO_DEFAULT_LANGUAGE_CODE }]),
            spendPermit: permiso,
          },
        );
        const sobre = parseDataforseoResponse(respuesta);
        const filas = consultasDeOverview(sobre.tasks[0]?.result ?? []);
        await budget.confirmSpend(permiso, sobre.cost);
        return { filas, costeUsd: sobre.cost };
      } catch (error) {
        if (isSafeRejection(error)) await budget.releaseSpend(permiso).catch(() => undefined);
        else logger.error({ evento: "seo.enriquecer.cobro_ambiguo", workspaceId: scope.workspaceId, siteId: scope.siteId, referenciaId: referencia, causa: error instanceof Error ? error.name : "desconocida" }, "Enriquecer: fallo tras enviar la petición, la reserva se mantiene hasta conciliarla");
        throw error;
      }
    },
  };
}
