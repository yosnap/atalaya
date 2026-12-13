import { createServerFn } from "@tanstack/react-start";
import { FeatureDisabledError } from "../seo/feature-disabled";
import type { SeccionUi } from "../../shared/alertas-ui";
import { cuentaDataforseoLista, DataforseoAccountRequiredError, getDataforseoState } from "../sources/dataforseo/account";
import {
  entradaCambiosBusquedas,
  entradaEnriquecerConsultas,
  entradaInformeSearchConsole,
  entradaInformeSearchConsoleEstricta,
  entradaPaginasDeConsulta,
  type CambiosBusquedasUi,
  type InformeSearchConsoleUi,
  type PaginasDeConsultaUi,
} from "../../shared/search-console-ui";
import { entradaGanancias, entradaTipoInvalido, type GananciasUi } from "../../shared/ganancias";
import { GSC_INFORME_USUARIO_LIMITS, SEO_RESEARCH_USER_LIMITS } from "../http/rate-limiter";
import { getLogger } from "../logger";
import { getGoogleDeps, getGoogleTokens } from "../oauth/runtime";
import { createSeoBudget } from "../seo/budget";
import { gananciasRapidas } from "../seo/ganancias/lectura";
import { entradaConsultasDePagina, type ConsultasDePaginaUi } from "../../shared/rastreador-ui";
import { cambiosBusquedas, consultasConocidas, consultasDePagina, informeSearchConsole, paginasDeConsulta, type InformeDeps } from "../seo/gsc-informe";
import { enriquecerWeb, type ResultadoEnriquecer } from "../seo/gsc-enriquecimiento";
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
  // `seccion` ya exige sesión y web; esta comprobación se queda porque la prueba estructural de puertas la busca en el ayudante local.
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}

async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

const SIN_OAUTH = "La conexión con Google no está configurada en este servidor.";

/** Límite por usuario que solo cuenta las lecturas que salen a Google: un acierto de caché no consume. */
function limitarGoogle(userId: string): () => Promise<void> {
  return async () => {
    const decision = await compartidos().limiterDeCuentasGoogle().consume(`gsc-informe:usuario:${userId}`, GSC_INFORME_USUARIO_LIMITS);
    if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
  };
}

function cuerpoVacio(estado: "modulo-apagado" | "error", mensaje: string | null): Omit<InformeSearchConsoleUi, keyof SeccionUi> {
  return { estado, mensaje, periodo: null, anterior: null, granularidad: "diaria", totales: null, serie: [], filas: [], totalFilas: 0, pagina: 1, truncado: false, truncadoSerie: false, filtrosIgnorados: false, puedeEnriquecer: false };
}

/** Informe de Search Console bajo demanda con caché de 12 horas. Solo el panel; REST y MCP siguen con `searchConsoleView`. */
export const getSearchConsoleInforme = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformeSearchConsoleUi>("seo.search-console-informe", {}, async () => {
      const q = entradaInformeSearchConsole.parse(bruto);
      registrarValoresInvalidos(bruto);
      const s = await seccion(q.siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, ...cuerpoVacio("modulo-apagado", "El módulo de SEO está apagado en esta web.") };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, ...cuerpoVacio("error", SIN_OAUTH) };
      const cuerpo = await informeSearchConsole({ ...deps, antesDeGoogle: limitarGoogle(s.userId) }, s.data, { workspaceId: s.workspaceId, siteId: q.siteId }, q);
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
      return { ...s.comun, ...(await cambiosBusquedas({ ...deps, antesDeGoogle: limitarGoogle(s.userId) }, { workspaceId: s.workspaceId, siteId: q.siteId }, undefined, q.tipoBusqueda)) };
    }),
  );

/** Ganancias rápidas: vistas de consultas y páginas (28 días frente a los 28 anteriores); misma puerta y mismo límite que Cambios en búsquedas. */
export const getGananciasRapidas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<GananciasUi>("seo.ganancias-rapidas", {}, async () => {
      const q = entradaGanancias.parse(bruto);
      const s = await seccion(q.siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, estado: "modulo-apagado", mensaje: "El módulo de SEO está apagado en esta web.", ganancias: null };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, estado: "error", mensaje: SIN_OAUTH, ganancias: null };
      return { ...s.comun, ...(await gananciasRapidas({ ...deps, antesDeGoogle: limitarGoogle(s.userId) }, { workspaceId: s.workspaceId, siteId: q.siteId }, undefined, q.cruce === true, q.enlaces === true)) };
    }),
  );

/** Registra un `?tipo=` inválido de Ganancias rápidas (la ruta lo normaliza); solo con sesión y web propias. */
export const registrarTipoGananciasInvalido = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<null>("seo.ganancias-rapidas.tipo-invalido", {}, async () => {
      const q = entradaTipoInvalido.parse(bruto);
      const s = await seccion(q.siteId);
      getLogger().warn(
        { evento: "seo.ganancias.parametros_invalidos", siteId: q.siteId, workspaceId: s.workspaceId, tipo: q.tipo },
        "Ganancias rápidas recibió un tipo inválido y se usa la primera vista",
      );
      return null;
    }),
  );

/** Páginas que posicionan una consulta (panel de la tabla de consultas): misma puerta de lectura y mismo límite por usuario. */
export const getPaginasDeConsulta = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<PaginasDeConsultaUi>("seo.search-console-paginas-consulta", {}, async () => {
      const q = entradaPaginasDeConsulta.parse(bruto);
      const s = await seccion(q.siteId);
      const vacio = { consulta: q.consulta, paginas: [], hayMas: false };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio, estado: "modulo-apagado", mensaje: "El módulo de SEO está apagado en esta web." };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, ...vacio, estado: "error", mensaje: SIN_OAUTH };
      return { ...s.comun, ...(await paginasDeConsulta({ ...deps, antesDeGoogle: limitarGoogle(s.userId) }, { workspaceId: s.workspaceId, siteId: q.siteId }, q)) };
    }),
  );

/** Consultas de una página rastreada en Search Console (panel «Consultas» del rastreador): misma puerta y mismo límite por usuario. */
export const getConsultasDePagina = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ConsultasDePaginaUi>("rastreador.consultas-pagina", {}, async () => {
      const q = entradaConsultasDePagina.parse(bruto);
      const s = await seccion(q.siteId);
      const vacio = { url: q.url, enPropiedad: true, consultas: [], hayMas: false };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio, estado: "modulo-apagado", mensaje: "El módulo de SEO está apagado en esta web." };
      const deps = depsInforme();
      if (!deps) return { ...s.comun, ...vacio, estado: "error", mensaje: SIN_OAUTH };
      return { ...s.comun, ...(await consultasDePagina({ ...deps, antesDeGoogle: limitarGoogle(s.userId) }, { workspaceId: s.workspaceId, siteId: q.siteId }, { url: q.url })) };
    }),
  );

/**
 * «Enriquecer»: volumen, CPC, dificultad, competencia e intención de las consultas elegidas con DataForSEO. Solo el
 * panel con permiso de escritura (una clave de API no llega aquí); lo ya enriquecido y vigente no se vuelve a pagar.
 */
export const enriquecerConsultas = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoEnriquecer>("seo.enriquecer-consultas", {}, async () => {
      const q = entradaEnriquecerConsultas.parse(bruto);
      const { data: datos, workspaceId, userId } = await escritura(q.siteId);
      if (!(await datos.seoFeatures.isEnabled(q.siteId, "enriquecimiento"))) throw new FeatureDisabledError("enriquecimiento", q.siteId);
      const deps = compartidos().dataforseoDeps();
      if (!cuentaDataforseoLista(await getDataforseoState(deps, workspaceId))) throw new DataforseoAccountRequiredError();
      const ids = { workspaceId, siteId: q.siteId };
      const informeDeps = depsInforme();
      const conocidas = informeDeps ? await consultasConocidas(informeDeps, ids, q.rango) : new Map<string, string>();
      const enriquecedor = createEnriquecedor(deps, createSeoBudget({ db: deps.db, workspaceId }));
      const r = await enriquecerWeb(
        {
          db: deps.db,
          logger: getLogger(),
          enriquecer: enriquecedor.enriquecer,
          consumirLimite: async () => {
            const decision = await compartidos().limiterDeCuentasGoogle().consume(`seo-enriquecer:usuario:${userId}`, SEO_RESEARCH_USER_LIMITS);
            if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
          },
        },
        ids,
        q.consultas,
        conocidas,
        compartidos().fechaMadrid(new Date()),
      );
      return { ...r, costeUsd: redondearUsd(r.costeUsd) };
    }),
  );

/** Registra (B5) los valores inválidos que el esquema tolerante sustituye por los de defecto: un rechazo silencioso sería un fallo invisible. */
function registrarValoresInvalidos(bruto: unknown): void {
  const estricto = entradaInformeSearchConsoleEstricta.safeParse(bruto);
  if (estricto.success) return;
  getLogger().warn(
    { evento: "seo.search_console.parametros_invalidos", incidencias: estricto.error.issues.slice(0, 10).map((i) => ({ ruta: i.path.join("."), mensaje: i.message })) },
    "La pantalla de Search Console recibió parámetros inválidos y se usan los de defecto",
  );
}
