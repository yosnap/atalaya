import { createServerFn } from "@tanstack/react-start";
import type { SeccionUi } from "../../shared/alertas-ui";
import { SEO_MAX_LLM_PROVIDERS, SEO_MAX_LLM_QUESTIONS, SEO_LLM_PROVIDERS } from "../../shared/seo";
import { entradaModelosIa, entradaPreguntaIa, entradaPreguntaIaCambio, entradaVisibilidadIa, entradaWebIa } from "../../shared/seo-ui";
import { SEO_RESEARCH_USER_LIMITS } from "../http/rate-limiter";
import { FeatureDisabledError } from "../seo/feature-disabled";
import { geoView, type VisibilidadIaVista } from "../seo/geo-view";
import { cuentaDataforseoLista, DataforseoAccountRequiredError, getDataforseoState } from "../sources/dataforseo/account";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { runUi } from "./run-ui";
import { LimitePeticionesError, PreguntaIaNoEncontradaError } from "./ui-errors";

async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}
async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

export type VisibilidadIaUi = SeccionUi &
  VisibilidadIaVista & {
    maximoPreguntas: number;
    maximoModelos: number;
    modelosDisponibles: readonly string[];
    funcionApagada: boolean;
    cuentaDatos: boolean;
  };

/** Preguntas, modelos y resultados de la semana. Solo lee lo guardado: no consulta a ningún modelo ni gasta. */
export const getVisibilidadIa = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<VisibilidadIaUi>("seo.visibilidad-ia", {}, async () => {
      const q = entradaVisibilidadIa.parse(bruto);
      const s = await seccion(q.siteId);
      const base = { maximoPreguntas: SEO_MAX_LLM_QUESTIONS, maximoModelos: SEO_MAX_LLM_PROVIDERS, modelosDisponibles: SEO_LLM_PROVIDERS as readonly string[] };
      if (!s.comun.moduloActivo) {
        return { ...s.comun, ...base, preguntas: [], modelos: [], semana: "", semanas: [], resultados: [], resumen: { respondidas: 0, conMencion: 0, citadas: 0, pendientes: 0, fallidas: 0 }, funcionApagada: false, cuentaDatos: false };
      }
      const vista = await geoView(s.data, q.siteId, q.semana);
      const cuenta = await getDataforseoState(compartidos().dataforseoDeps(), s.workspaceId);
      return { ...s.comun, ...base, ...vista, funcionApagada: !(await s.data.seoFeatures.isEnabled(q.siteId, "geo")), cuentaDatos: cuentaDataforseoLista(cuenta) };
    }),
  );

/** Añade una pregunta propia (ya confirmada: la escribe una persona). No gasta nada. */
export const anadirPreguntaIa = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ estado: "añadida" | "reactivada" | "duplicada" }>("seo.ia-pregunta-anadir", {}, async () => {
      const q = entradaPreguntaIa.parse(bruto);
      const { data } = await escritura(q.siteId);
      const r = await data.seoGeo.addQuestion(q.siteId, q.question);
      // Una pregunta sembrada y sin confirmar que la persona vuelve a escribir queda confirmada: es lo que pretendía.
      if (!r.pregunta.confirmada) {
        await data.seoGeo.confirm(q.siteId, [r.pregunta.id]);
        return { estado: "añadida" as const };
      }
      return { estado: r.estado };
    }),
  );

/** Propone preguntas a partir de las palabras seguidas. Quedan sin confirmar: no se consultan hasta que las confirmes. */
export const sembrarPreguntasIa = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ creadas: number }>("seo.ia-pregunta-sembrar", {}, async () => {
      const q = entradaWebIa.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { creadas: await data.seoGeo.seedFromKeywords(q.siteId) };
    }),
  );

/** Confirma, edita o activa/desactiva una pregunta. Nunca borra: el histórico se conserva. */
export const cambiarPreguntaIa = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ ok: true }>("seo.ia-pregunta-cambiar", {}, async () => {
      const q = entradaPreguntaIaCambio.parse(bruto);
      const { data } = await escritura(q.siteId);
      if (q.question !== undefined && (await data.seoGeo.edit(q.siteId, q.questionId, q.question, { confirmar: q.confirmar === true })) === null) throw new PreguntaIaNoEncontradaError();
      if (q.active !== undefined && (await data.seoGeo.setActive(q.siteId, q.questionId, q.active)) === null) throw new PreguntaIaNoEncontradaError();
      if (q.confirmar && q.question === undefined) await data.seoGeo.confirm(q.siteId, [q.questionId]);
      return { ok: true as const };
    }),
  );

/** Elige los modelos que se consultan (máximo 3 por web). */
export const guardarModelosIa = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ modelos: string[] }>("seo.ia-modelos", {}, async () => {
      const q = entradaModelosIa.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { modelos: await data.seoGeo.setProviders(q.siteId, q.modelos) };
    }),
  );

/** Una ronda pedida hace menos de esto se da por viva: no se encola otra. */
const VENTANA_RONDA_VIVA_MS = 30 * 60_000;

/**
 * Pide al trabajador una ronda de visibilidad en IA. El panel no habla con el proveedor ni tiene permiso para escribir
 * tareas: deja una solicitud y el trabajador (con su cerrojo por web) hace la ronda. Si ya hay una pendiente o en curso
 * no se encola otra. Con la función apagada o sin cuenta no se pide nada; repetir la ronda no paga dos veces.
 */
export const lanzarVisibilidadIa = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ estado: "en_cola" | "ya_en_cola" }>("seo.ia-lanzar", {}, async () => {
      const q = entradaWebIa.parse(bruto);
      const { data, workspaceId, userId } = await escritura(q.siteId);
      if (!(await data.seoFeatures.isEnabled(q.siteId, "geo"))) throw new FeatureDisabledError("geo", q.siteId);
      const decision = await compartidos().limiterDeCuentasGoogle().consume(`seo-geo:usuario:${userId}`, SEO_RESEARCH_USER_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      if (!cuentaDataforseoLista(await getDataforseoState(compartidos().dataforseoDeps(), workspaceId))) throw new DataforseoAccountRequiredError();
      const solicitudes = await data.syncRequests.listPending();
      const [ultimo] = await data.syncJobs.list({ siteId: q.siteId, source: "seo_geo", limit: 1 });
      const viva = ultimo && (ultimo.status === "pendiente" || ultimo.status === "en_curso") && Date.now() - ultimo.createdAt.getTime() < VENTANA_RONDA_VIVA_MS;
      if (viva || solicitudes.some((s) => s.siteId === q.siteId && s.source === "seo_geo")) return { estado: "ya_en_cola" as const };
      await data.syncRequests.create({ siteId: q.siteId, source: "seo_geo", kind: "demanda" });
      return { estado: "en_cola" as const };
    }),
  );
