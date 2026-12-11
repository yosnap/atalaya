import { createServerFn } from "@tanstack/react-start";
import type { SeccionUi } from "../../shared/alertas-ui";
import { cuentaDataforseoLista, DataforseoAccountRequiredError, getDataforseoState } from "../sources/dataforseo/account";
import {
  entradaCambiosBusquedas,
  entradaEnriquecerConsultas,
  entradaInformeSearchConsole,
  type CambiosBusquedasUi,
  type InformeSearchConsoleUi,
} from "../../shared/search-console-ui";
import { GSC_INFORME_WEB_LIMITS, SEO_RESEARCH_USER_LIMITS } from "../http/rate-limiter";
import { getLogger } from "../logger";
import { getGoogleDeps, getGoogleTokens } from "../oauth/runtime";
import { createSeoBudget } from "../seo/budget";
import { cambiosBusquedas, informeSearchConsole, type InformeDeps } from "../seo/gsc-informe";
import { guardarEnriquecimientos, leerEnriquecimientos } from "../seo/gsc-enriquecimiento";
import { redondearUsd } from "../seo/prices";
import { createEnriquecedor } from "../sources/dataforseo/enriquecer";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { compartidos } from "./seo-functions";
import { runUi } from "./run-ui";
import { LimitePeticionesError } from "./ui-errors";

/** Dependencias de lectura de Search Console; sin cliente OAuth de lectura no hay tokens y no se sale a Google. */
function depsInforme(): InformeDeps | null {
  const tokens = getGoogleTokens();
  if (!tokens) return null;
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport, tokens, logger: getLogger() };
}

/** Puerta de la web a la vista: sesión, espacio y permiso antes de cualquier lectura, y luego los datos comunes de SEO. */
async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}

async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

const SIN_OAUTH = "La conexión con Google no está configurada en este servidor.";

async function limitarWeb(siteId: string): Promise<void> {
  const decision = await compartidos().limiterDeCuentasGoogle().consume(`gsc-informe:web:${siteId}`, GSC_INFORME_WEB_LIMITS);
  if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
}

function cuerpoVacio(estado: "modulo-apagado" | "error", mensaje: string | null): Omit<InformeSearchConsoleUi, keyof SeccionUi> {
  return { estado, mensaje, periodo: null, anterior: null, granularidad: "diaria", totales: null, serie: [], filas: [], totalFilas: 0, pagina: 1, truncado: false, filtrosIgnorados: false, puedeEnriquecer: false };
}

/** Informe de Search Console bajo demanda con caché de 12 horas. Solo el panel; REST y MCP siguen con `searchConsoleView`. */
export const getSearchConsoleInforme = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformeSearchConsoleUi>("seo.search-console-informe", {}, async () => {
      const q = entradaInformeSearchConsole.parse(bruto);
      const s = await seccion(q.siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, ...cuerpoVacio("modulo-apagado", "El módulo de SEO está apagado en esta web.") };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, ...cuerpoVacio("error", SIN_OAUTH) };
      await limitarWeb(q.siteId);
      const cuerpo = await informeSearchConsole(deps, s.data, { workspaceId: s.workspaceId, siteId: q.siteId }, q);
      return { ...s.comun, ...cuerpo, puedeEnriquecer: cuerpo.puedeEnriquecer && s.comun.puedeGestionar };
    }),
  );

/** Cambios en búsquedas: últimos 28 días frente a los 28 anteriores. */
export const getCambiosBusquedas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CambiosBusquedasUi>("seo.cambios-busquedas", {}, async () => {
      const q = entradaCambiosBusquedas.parse(bruto);
      const s = await seccion(q.siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, estado: "modulo-apagado", mensaje: "El módulo de SEO está apagado en esta web.", cambios: null };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, estado: "error", mensaje: SIN_OAUTH, cambios: null };
      await limitarWeb(q.siteId);
      return { ...s.comun, ...(await cambiosBusquedas(deps, { workspaceId: s.workspaceId, siteId: q.siteId })) };
    }),
  );

/**
 * «Enriquecer»: volumen, CPC, dificultad, competencia e intención de las consultas elegidas con DataForSEO. Solo el
 * panel con permiso de escritura (una clave de API no llega aquí); lo ya enriquecido y vigente no se vuelve a pagar.
 */
export const enriquecerConsultas = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ enriquecidas: number; costeUsd: number }>("seo.enriquecer-consultas", {}, async () => {
      const q = entradaEnriquecerConsultas.parse(bruto);
      const { workspaceId, userId } = await escritura(q.siteId);
      const deps = compartidos().dataforseoDeps();
      if (!cuentaDataforseoLista(await getDataforseoState(deps, workspaceId))) throw new DataforseoAccountRequiredError();
      const ids = { workspaceId, siteId: q.siteId };
      const consultas = [...new Set(q.consultas.map((c) => c.trim().toLocaleLowerCase("es")))];
      const vigentes = await leerEnriquecimientos(deps.db, ids, consultas);
      const pendientes = consultas.filter((c) => !vigentes.has(c));
      if (pendientes.length === 0) return { enriquecidas: 0, costeUsd: 0 };
      const decision = await compartidos().limiterDeCuentasGoogle().consume(`seo-enriquecer:usuario:${userId}`, SEO_RESEARCH_USER_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      const { filas, costeUsd } = await createEnriquecedor(deps, createSeoBudget({ db: deps.db, workspaceId })).enriquecer(ids, pendientes, compartidos().fechaMadrid(new Date()));
      await guardarEnriquecimientos(deps.db, ids, filas);
      return { enriquecidas: filas.length, costeUsd: redondearUsd(costeUsd) };
    }),
  );
