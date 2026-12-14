import { z } from "zod";
import { SEO_LLM_QUESTION_MAX_LENGTH, type SeoLlmProvider } from "../../../shared/seo";
import { ModuleDisabledError, createGuardedRequester } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import type { SpendPermit } from "../../connectors/spend-permit";
import { isModuleActive } from "../../db";
import { DuplicateReservationError, type SeoBudget } from "../../seo/budget";
import { AmbiguousChargeError, isSafeRejection } from "../../seo/charge-outcome";
import { leerRespuestaLlm, type RespuestaLlm } from "../../seo/geo-detect";
import { estimateLlmTaskUsd } from "../../seo/prices";
import { getLogger } from "../../logger";
import { getDataforseoCredentials, type DataforseoDeps } from "./account";
import { parseDataforseoResponse } from "./envelope";

const BASE = "https://api.dataforseo.com/v3/ai_optimization";

/**
 * Modelo concreto por familia. Son nombres fijos en código, todavía sin contrastar con la lista de modelos de la cuenta
 * real: si el proveedor retira uno, las tareas de esa familia fallan hasta que se actualice aquí.
 */
const MODELO_POR_FAMILIA: Record<SeoLlmProvider, string> = {
  chat_gpt: "gpt-4o-mini",
  claude: "claude-3-5-haiku-latest",
  gemini: "gemini-2.0-flash",
  perplexity: "sonar",
};

/** Referencia de gasto: una por pregunta, familia y semana (un reintento no paga dos veces). */
export function referenciaGeo(questionId: string, provider: SeoLlmProvider, semana: string): string {
  return `llm:${questionId}:${provider}:${semana}`;
}

const readySchema = z.looseObject({ id: z.string(), tag: z.string().nullish() });

export interface ScopeGeo {
  workspaceId: string;
  siteId: string;
}

/**
 * Cliente de respuestas de modelos de lenguaje (visibilidad en IA). Solo lo invocan el trabajador y el panel
 * autenticado: ninguna clave de API llega aquí. Sin módulo SEO activo, sin función encendida o sin presupuesto,
 * no sale ninguna petición. Publicar una tarea reserva el gasto y lo deja abierto hasta recoger su resultado.
 */
export function createGeoClient(deps: DataforseoDeps, budget: SeoBudget) {
  const logger = deps.logger ?? getLogger();

  async function preparar(scope: ScopeGeo) {
    if (!(await isModuleActive(deps.db, { workspaceId: scope.workspaceId, siteId: scope.siteId, module: "seo" }))) throw new ModuleDisabledError("seo");
    const credenciales = await getDataforseoCredentials(deps, scope.workspaceId);
    return createGuardedRequester({
      db: deps.db,
      module: "seo",
      transport: withReadAllowlist(deps.transport),
      getAuthorization: () => `Basic ${Buffer.from(`${credenciales.login}:${credenciales.password}`).toString("base64")}`,
    });
  }

  return {
    /**
     * Publica la pregunta en un modelo y devuelve el id de tarea. `FeatureDisabledError` y `BudgetExceededError`
     * salen de la reserva (antes de cualquier petición); `DuplicateReservationError` si esa terna ya se pidió.
     */
    async publicar(scope: ScopeGeo, tarea: { questionId: string; provider: SeoLlmProvider; semana: string; pregunta: string }): Promise<{ taskId: string }> {
      const referenciaId = referenciaGeo(tarea.questionId, tarea.provider, tarea.semana);
      if (await budget.hasCommittedReference(referenciaId)) {
        logger.warn({ evento: "seo.geo.gasto_previo", ...scope, questionId: tarea.questionId, provider: tarea.provider }, "Pregunta ya publicada esta semana: no se repite la llamada");
        throw new DuplicateReservationError(referenciaId);
      }
      const pedir = await preparar(scope);
      const permiso: SpendPermit = await budget.reserveSpend({ siteId: scope.siteId, kind: "llm", feature: "geo", referenceId: referenciaId, estimatedUsd: estimateLlmTaskUsd() });
      try {
        const respuesta = await pedir(scope, {
          url: `${BASE}/${tarea.provider}/llm_responses/task_post`,
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify([{ user_prompt: tarea.pregunta.slice(0, SEO_LLM_QUESTION_MAX_LENGTH), model_name: MODELO_POR_FAMILIA[tarea.provider], web_search: true, max_output_tokens: 1024, tag: referenciaId.slice(0, 255) }]),
          spendPermit: permiso,
        });
        const sobre = parseDataforseoResponse(respuesta);
        const id = sobre.tasks[0]?.id;
        if (!id) throw new AmbiguousChargeError("El proveedor no devolvió el identificador de la tarea: pudo crearse y cobrarse.", 200);
        return { taskId: id };
      } catch (error) {
        if (isSafeRejection(error)) await budget.releaseSpend(permiso).catch(() => undefined);
        else logger.error({ evento: "seo.geo.cobro_ambiguo", ...scope, referenciaId, estimadoUsd: permiso.estimatedUsd, causa: error instanceof Error ? error.name : "desconocida" }, "Fallo tras enviar la petición: la reserva se mantiene hasta conciliarla");
        throw error;
      }
    },

    /** Ids de las tareas ya terminadas de una familia (la consulta es gratuita). */
    async listas(scope: ScopeGeo, provider: SeoLlmProvider): Promise<Set<string>> {
      const pedir = await preparar(scope);
      const sobre = parseDataforseoResponse(await pedir(scope, { url: `${BASE}/${provider}/llm_responses/tasks_ready`, method: "GET" }));
      const ids = new Set<string>();
      for (const t of sobre.tasks) for (const crudo of t.result) {
        const r = readySchema.safeParse(crudo);
        if (r.success) ids.add(r.data.id);
      }
      return ids;
    },

    /** Recoge la respuesta de una tarea terminada (gratuito). `null` si el resultado no tiene la forma esperada. */
    async recoger(scope: ScopeGeo, provider: SeoLlmProvider, taskId: string): Promise<{ respuesta: RespuestaLlm; costeUsd: number } | null> {
      const pedir = await preparar(scope);
      const sobre = parseDataforseoResponse(await pedir(scope, { url: `${BASE}/${provider}/llm_responses/task_get/${encodeURIComponent(taskId)}`, method: "GET" }));
      const respuesta = leerRespuestaLlm(sobre.tasks[0]?.result[0]);
      if (!respuesta) return null;
      return { respuesta, costeUsd: sobre.tasks[0]?.cost || sobre.cost || respuesta.costeUsd || 0 };
    },
  };
}
