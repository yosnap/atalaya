import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { FeatureDisabledError } from "../seo/feature-disabled";
import { randomUUID } from "node:crypto";
import { dataforseoAccountInputSchema } from "../../shared/dataforseo-schema";
import { esGestorDeEspacio } from "../../shared/roles";
import type { SeccionUi } from "../../shared/alertas-ui";
import { SEO_AUDIT_HARD_MAX_PAGES, normalizeKeyword, seoBudgetSchema, type SeoIssueTipo } from "../../shared/seo";
import type { Freshness } from "../seo/freshness";
import type { SeoLineResult } from "../../shared/seo-schema";
import {
  TODOS,
  entradaAccionGrupo,
  entradaAccionSeleccion,
  entradaAccionProblema,
  entradaAjustesAuditoria,
  entradaContextoSeleccion,
  entradaIdsProblemas,
  entradaInvestigar,
  entradaInvestigacion,
  entradaPromoverInvestigada,
  entradaAuditoriaDetalle,
  entradaConsultasSeo,
  entradaPalabras,
  entradaPlanAccion,
  entradaPresupuesto,
  entradaProblemas,
  entradaProblemasGrupo,
  entradaQuitarPalabra,
  entradaSeguirConsulta,
  entradaWebSeo,
} from "../../shared/seo-ui";
import { SiteNotFoundError, type WorkspaceData } from "../db";
import { SeoKeywordInvalidError, seoSiteSettingSchema } from "../db/repositories/seo";
import { INVESTIGACION_RUNS_POR_PAGINA } from "../db/repositories/seo-research";
import { getGoogleDeps } from "../oauth/runtime";
import { createSeoBudget } from "../seo/budget";
import { compromisoDelMes } from "../seo/rangos-compromiso";
import { construirFilasRangos, type FilaRango } from "../seo/ranks-view";
import type { CompromisoRangosUi } from "../../shared/rangos-ui";
import { checkDefinition } from "../seo/checks";
import { impresionesDelPlan } from "../seo/gsc-impresiones";
import { codesPorTipo, planPorTipo } from "../reports/plan";
import { construirContextoProblemas, type ProblemaContexto } from "../seo/plan-accion";
import { cwvFreshness, consultasView, gscRange, indexingView, latestCwv, latestPageSpeed, ranksView, searchConsoleView, seoRange, seoSummary, serializeAudit, serializeIssue, serializeKeyword, CONSULTAS_POR_PAGINA, type SeoSummary } from "../seo/read-model";
import { cuentaDataforseoLista, DataforseoAccountRequiredError, getDataforseoState, removeDataforseoAccount, saveDataforseoAccount, type DataforseoDeps } from "../sources/dataforseo/account";
import { createLabsClient } from "../sources/dataforseo/labs";
import { redondearUsd } from "../seo/prices";
import { getGoogleAccountState, googleAccountInputSchema, removeGoogleAccount, saveGoogleAccount, type GooglePublicDeps } from "../sources/google-public/account";
import { createRateLimiter, GOOGLE_PUBLIC_SAVE_USER_LIMITS, SEO_RESEARCH_USER_LIMITS } from "../http/rate-limiter";
import { requestSeoBackfill } from "../sources/search-console/backfill";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { SeoModuloApagadoError, SeoPermissionError, LimitePeticionesError, InvestigacionFilaNoEncontradaError } from "./ui-errors";



/**
 * Sesión del panel, la web del espacio y los datos comunes de la sección. Una web de otro espacio no existe y
 * los colaboradores no tienen nada de SEO: su acceso es asesor, informes e historial, no la sección SEO entera.
 */
async function seccion(siteId: string): Promise<{ data: WorkspaceData; comun: SeccionUi; workspaceId: string; userId: string }> {
  const sesion = await requireSesionConAlcance();
  const web = await exigirWeb(sesion, siteId);
  if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
  const moduloActivo = await sesion.data.modules.isActive("seo", web.id);
  return {
    data: sesion.data,
    workspaceId: sesion.workspaceId,
    userId: sesion.userId,
    comun: { web: { id: web.id, name: web.name, domain: web.domain }, moduloActivo, puedeGestionar: esGestorDeEspacio(sesion.role) },
  };
}

/** Quien puede escribir: gestor del espacio y módulo SEO encendido en la web. */
async function escritura(siteId: string) {
  const s = await seccion(siteId);
  if (!s.comun.puedeGestionar) throw new SeoPermissionError();
  if (!s.comun.moduloActivo) throw new SeoModuloApagadoError();
  return s;
}

async function gestorDeEspacio() {
  const sesion = await requireSesionConAlcance();
  if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
  return sesion;
}

function dataforseoDeps(): DataforseoDeps {
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport };
}

/** Lectura con el módulo apagado: sin datos y sin leer nada; la pantalla avisa. */
async function lectura<T>(siteId: string, vacio: T, leer: (s: Awaited<ReturnType<typeof seccion>>) => Promise<T>): Promise<SeccionUi & T> {
  const s = await seccion(siteId);
  return { ...s.comun, ...(s.comun.moduloActivo ? await leer(s) : vacio) };
}

export type ResumenSeoUi = SeccionUi & { resumen: SeoSummary | null; puedeRellenar: boolean };
export const getSeoResumen = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResumenSeoUi>("seo.resumen", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const cuenta = await getDataforseoState(dataforseoDeps(), sesion.workspaceId);
      const cuentaGoogle = await getGoogleAccountState(depsCuentaGoogle(), sesion.workspaceId);
      return lectura<{ resumen: SeoSummary | null; puedeRellenar: boolean }>(siteId, { resumen: null, puedeRellenar: false }, async ({ data }) => ({
        resumen: await seoSummary(data, siteId, new Date(), { dataforseo: cuentaDataforseoLista(cuenta), googlePublicKey: cuentaGoogle.configurada }),
        puedeRellenar: (await data.connections.list(siteId)).some((c) => c.source === "search_console" && c.status === "active"),
      }));
    }),
  );

export type SearchConsoleSeoUi = SeccionUi & { rango: { from: string; to: string }; consola: Awaited<ReturnType<typeof searchConsoleView>> | null; indexacion: Awaited<ReturnType<typeof indexingView>> | null; puedeRellenar: boolean };
export const getSeoSearchConsole = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<SearchConsoleSeoUi>("seo.search-console", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const ahora = new Date();
      const rango = gscRange({}, ahora, 90);
      return lectura<Omit<SearchConsoleSeoUi, keyof SeccionUi>>(siteId, { rango, consola: null, indexacion: null, puedeRellenar: false }, async ({ data }) => ({
        rango,
        consola: await searchConsoleView(data, siteId, rango, ahora),
        indexacion: await indexingView(data, siteId, ahora),
        puedeRellenar: (await data.connections.list(siteId)).some((c) => c.source === "search_console" && c.status === "active"),
      }));
    }),
  );

/**
 * Lista completa de consultas de Search Console del rango (solo del panel: REST y MCP siguen con
 * `searchConsoleView`, que no cambia). Con el módulo apagado no se lee nada y sale vacía.
 */
export type ConsultasSeoUi = SeccionUi & { rango: { from: string; to: string } } & Awaited<ReturnType<typeof consultasView>>;
export const getSeoConsultas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ConsultasSeoUi>("seo.consultas", {}, async () => {
      const q = entradaConsultasSeo.parse(bruto);
      const rango = gscRange({}, new Date(), 90);
      const vacio = { rango, filas: [], total: 0, pagina: 1, porPagina: CONSULTAS_POR_PAGINA, palabras: [] as { id: string; keyword: string }[] };
      return lectura(q.siteId, vacio, async ({ data }) => ({ rango, ...(await consultasView(data, q.siteId, rango, q)) }));
    }),
  );

/** Seguir una consulta de Search Console como palabra clave: la alta la hace `addMany` (tope, duplicadas y cerrojo incluidos). */
export const seguirConsulta = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ linea: SeoLineResult }>("seo.seguir-consulta", {}, async () => {
      const q = entradaSeguirConsulta.parse(bruto);
      const { data } = await escritura(q.siteId);
      const lineas = await data.seoKeywords.addMany(q.siteId, q.consulta);
      return { linea: lineas[0] ?? { line: 1, text: q.consulta, status: "invalida", message: "No se ha podido seguir la consulta." } };
    }),
  );

// ── Investigación de palabras clave ─────────────────────────────────────────────

/** El día de Madrid como `AAAA-MM-DD`: la referencia de gasto de una investigación es por día natural. */
function fechaMadrid(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

export interface FilaInvestigadaUi {
  id: string;
  keyword: string;
  volume: number | null;
  competition: number | null;
  cpc: number | null;
  source: string;
  promovida: boolean;
}

export type InvestigacionSeoUi = SeccionUi & {
  runs: { runId: string; seed: string; researchedAt: string; filas: number }[];
  totalRuns: number;
  pagina: number;
  porPagina: number;
  run: string | null;
  filas: FilaInvestigadaUi[];
  cuentaDataforseo: boolean;
  /** La función de investigación está apagada para esta web: no se gasta nada hasta encenderla en Consumo. */
  funcionApagada: boolean;
};

function serializeFilaInvestigada(fila: { id: string; keyword: string; volume: number | null; competition: string | null; cpc: string | null; source: string; promotedKeywordId: string | null }): FilaInvestigadaUi {
  return {
    id: fila.id,
    keyword: fila.keyword,
    volume: fila.volume,
    competition: fila.competition === null ? null : Number(fila.competition),
    cpc: fila.cpc === null ? null : Number(fila.cpc),
    source: fila.source,
    promovida: fila.promotedKeywordId !== null,
  };
}

/** Histórico de investigaciones y filas de la investigación seleccionada, todo acotado a la web. */
export const getSeoInvestigacion = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InvestigacionSeoUi>("seo.investigacion", {}, async () => {
      const q = entradaInvestigacion.parse(bruto);
      const vacio: Omit<InvestigacionSeoUi, keyof SeccionUi> = { runs: [], totalRuns: 0, pagina: 1, porPagina: INVESTIGACION_RUNS_POR_PAGINA, run: null, filas: [], cuentaDataforseo: false, funcionApagada: false };
      return lectura(q.siteId, vacio, async (s) => {
        const cuenta = await getDataforseoState(dataforseoDeps(), s.workspaceId);
        const { runs, total } = await s.data.seoResearch.listarRuns(q.siteId, q.pagina);
        const filas = q.run ? await s.data.seoResearch.listarFilas(q.run, q.siteId) : [];
        return {
          runs: runs.map((r) => ({ runId: r.runId, seed: r.seed, researchedAt: r.researchedAt.toISOString(), filas: r.filas })),
          totalRuns: total,
          pagina: q.pagina,
          porPagina: INVESTIGACION_RUNS_POR_PAGINA,
          run: q.run ?? null,
          filas: filas.map(serializeFilaInvestigada),
          cuentaDataforseo: cuentaDataforseoLista(cuenta),
          funcionApagada: !(await s.data.seoFeatures.isEnabled(q.siteId, "investigacion")),
        };
      });
    }),
  );

/**
 * Investigación a demanda: sugerencias y palabras relacionadas de Labs más volumen de Keywords Data.
 * Solo el panel con permiso de escritura; REST y MCP no disparan gasto.
 */
export const investigarPalabrasClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ runId: string; filas: number; costeUsd: number; parcial: Array<"relacionadas" | "volumen"> }>("seo.investigar-palabras", {}, async () => {
      const q = entradaInvestigar.parse(bruto);
      const { data, workspaceId, userId } = await escritura(q.siteId);
      const semilla = normalizeKeyword(q.semilla);
      if (semilla === null) throw new SeoKeywordInvalidError();
      if (!(await data.seoFeatures.isEnabled(q.siteId, "investigacion"))) throw new FeatureDisabledError("investigacion", q.siteId);
      const decision = await limiterDeCuentasGoogle().consume(`seo-investigacion:usuario:${userId}`, SEO_RESEARCH_USER_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      const cuenta = await getDataforseoState(dataforseoDeps(), workspaceId);
      if (!cuentaDataforseoLista(cuenta)) throw new DataforseoAccountRequiredError();
      const deps = dataforseoDeps();
      const resultado = await createLabsClient(deps, createSeoBudget({ db: deps.db, workspaceId })).investigar({ workspaceId, siteId: q.siteId }, semilla, fechaMadrid(new Date()));
      const runId = randomUUID();
      await data.seoResearch.guardarInvestigacion({
        siteId: q.siteId,
        runId,
        seed: semilla,
        filas: resultado.filas.map((fila) => ({ keyword: fila.keyword, volume: fila.volume, competition: fila.competition, cpc: fila.cpc, source: fila.source })),
      });
      return { runId, filas: resultado.filas.length, costeUsd: redondearUsd(resultado.costeUsd), parcial: resultado.parcial };
    }),
  );

/** Pasa una palabra investigada al seguimiento: el alta la hace `addMany` (tope y duplicadas de siempre). */
export const promoverPalabraInvestigada = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ linea: SeoLineResult }>("seo.promover-investigada", {}, async () => {
      const q = entradaPromoverInvestigada.parse(bruto);
      const { data } = await escritura(q.siteId);
      const fila = await data.seoResearch.obtenerFila(q.filaId, q.siteId);
      if (fila === null) throw new InvestigacionFilaNoEncontradaError();
      const lineas = await data.seoKeywords.addMany(q.siteId, fila.keyword);
      const linea = lineas[0] ?? { line: 1, text: fila.keyword, status: "invalida" as const, message: "No se ha podido seguir la palabra." };
      if (linea.status === "añadida" || linea.status === "reactivada" || linea.status === "duplicada") {
        const palabra = await data.seoKeywords.buscarPorKeyword(q.siteId, normalizeKeyword(fila.keyword) ?? fila.keyword);
        if (palabra) await data.seoResearch.marcarPromovida(q.filaId, palabra.id);
      }
      return { linea };
    }),
  );

export type CwvSeoUi = SeccionUi & { frescura: Freshness | null; campo: Awaited<ReturnType<typeof latestCwv>>; laboratorio: Awaited<ReturnType<typeof latestPageSpeed>>; claveGoogle: boolean };
export const getSeoCwv = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CwvSeoUi>("seo.cwv", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const ahora = new Date();
      return lectura<Omit<CwvSeoUi, keyof SeccionUi>>(siteId, { frescura: null, campo: [], laboratorio: [], claveGoogle: false }, async (s) => {
        // Sin clave de Google en Integraciones, CrUX y PageSpeed no se leen: la pestaña lo dice en vez de echar la culpa al tráfico.
        const cuentaGoogle = await getGoogleAccountState(depsCuentaGoogle(), s.workspaceId);
        const campo = await latestCwv(s.data, siteId, ahora);
        return { frescura: await cwvFreshness(s.data, siteId, campo, ahora), campo, laboratorio: await latestPageSpeed(s.data, siteId, ahora), claveGoogle: cuentaGoogle.configurada };
      });
    }),
  );

export type PalabrasSeoUi = SeccionUi & { palabras: ReturnType<typeof serializeKeyword>[]; posiciones: Awaited<ReturnType<typeof ranksView>>["rows"]; filas: FilaRango[]; compromiso: CompromisoRangosUi; truncado: boolean; frescura: Freshness | null; rango: { from: string; to: string }; maximoActivas: number };
export const getSeoPalabras = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<PalabrasSeoUi>("seo.palabras", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const ahora = new Date();
      const rango = seoRange({}, ahora, 90);
      return lectura<Omit<PalabrasSeoUi, keyof SeccionUi>>(siteId, { palabras: [], posiciones: [], filas: [], compromiso: { comprometidoUsd: 0, presupuestoUsd: 0, palabrasActivas: 0, diasRestantes: 0 }, truncado: false, frescura: null, rango, maximoActivas: 100 }, async ({ data, workspaceId }) => {
        const vista = await ranksView(data, siteId, rango, ahora);
        const activas = (await data.seo.listKeywords(siteId)).filter((k) => k.active);
        const lecturas = vista.rows.map((r) => ({ keywordId: r.keywordId, date: r.date, position: r.position, url: r.datosExternos.url, serpFeatures: r.serpFeatures }));
        return {
          palabras: activas.map(serializeKeyword),
          posiciones: vista.rows,
          filas: construirFilasRangos(activas, lecturas),
          compromiso: await compromisoDelMes(createSeoBudget({ db: dataforseoDeps().db, workspaceId }), activas.length, fechaMadrid(ahora)),
          truncado: vista.truncated,
          frescura: vista.freshness,
          rango,
          maximoActivas: 100,
        };
      });
    }),
  );

export type AuditoriaSeoUi = SeccionUi & {
  auditorias: ReturnType<typeof serializeAudit>[];
  ajustes: { auditMode: "demanda" | "mensual"; auditMaxPages: number; auditJavascript: boolean };
  maximoPaginas: number;
  enCurso: boolean;
  /** La cuenta de DataForSEO está lista: sin ella no se puede pedir auditoría. */
  cuentaLista: boolean;
};
export const getSeoAuditoria = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<AuditoriaSeoUi>("seo.auditoria", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const s = await seccion(siteId);
      const [ajustes, auditorias, activa, cuenta] = await Promise.all([s.data.seo.getSiteSetting(siteId), s.data.seo.listAudits(siteId, 20), s.data.seo.activeAudit(siteId), getDataforseoState(dataforseoDeps(), s.workspaceId)]);
      return {
        ...s.comun,
        auditorias: s.comun.moduloActivo ? auditorias.map(serializeAudit) : [],
        ajustes: { auditMode: ajustes.auditMode, auditMaxPages: ajustes.auditMaxPages, auditJavascript: ajustes.auditJavascript },
        maximoPaginas: SEO_AUDIT_HARD_MAX_PAGES,
        enCurso: s.comun.moduloActivo && activa !== undefined && activa !== null,
        cuentaLista: cuentaDataforseoLista(cuenta),
      };
    }),
  );

/** Tope de problemas que muestra el detalle de una auditoría; el resto se avisa con «hay más». */
const DETALLE_PROBLEMAS_TOPE = 200;

/** Un problema del detalle de auditoría, con el nombre propio de su comprobación resuelto en servidor. */
export type ProblemaDetalleUi = ProblemaUi & { titulo: string };
export type AuditoriaDetalleUi = SeccionUi & {
  auditoria: ReturnType<typeof serializeAudit> | null;
  problemas: ProblemaDetalleUi[];
  truncado: boolean;
};
/** El detalle de una auditoría: sus datos y los problemas que encontró (hallados o redetectados en ella). La de otro espacio o de otra web no existe. */
export const getAuditoriaDetalle = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<AuditoriaDetalleUi>("seo.auditoria.detalle", {}, async () => {
      const q = entradaAuditoriaDetalle.parse(bruto);
      return lectura<Omit<AuditoriaDetalleUi, keyof SeccionUi>>(q.siteId, { auditoria: null, problemas: [], truncado: false }, async ({ data }) => {
        const auditoria = await data.seo.getAudit(q.siteId, q.auditId);
        if (auditoria === undefined) return { auditoria: null, problemas: [], truncado: false };
        const pagina = await data.seoIssues.list(q.siteId, { auditId: q.auditId, limit: DETALLE_PROBLEMAS_TOPE });
        return { auditoria: serializeAudit(auditoria), problemas: pagina.items.map((i) => ({ ...aProblemaUi(serializeIssue(i)), titulo: checkDefinition(i.checkCode)?.title ?? i.checkCode })), truncado: pagina.nextCursor !== null };
      });
    }),
  );

/** Problema con el detalle externo ya como texto corto: es dato de fuera, nunca instrucciones. */
export interface ProblemaUi extends Omit<ReturnType<typeof serializeIssue>, "datosExternos"> {
  datosExternos: { url: string; detail: string };
}
const aProblemaUi = (i: ReturnType<typeof serializeIssue>): ProblemaUi => ({ ...i, datosExternos: { url: i.datosExternos.url, detail: JSON.stringify(i.datosExternos.detail).slice(0, 300) } });

/** Un grupo de la vista agrupada: una comprobación del catálogo con su nombre, consejo y recuentos. */
export interface GrupoProblemasUi {
  checkCode: string;
  severity: string;
  titulo: string;
  advice: string;
  tipo: SeoIssueTipo;
  abierto: number;
  resuelto: number;
  ignorado: number;
  total: number;
}
export type ProblemasAgrupadosUi = SeccionUi & { grupos: GrupoProblemasUi[]; abiertos: Record<string, number> };

/** Orden de la escala de gravedad (crítica primero); lo desconocido va al final. */
const ORDEN_GRAVEDAD: Record<string, number> = { critica: 0, alta: 1, media: 2, baja: 3 };

export const getSeoProblemas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ProblemasAgrupadosUi>("seo.problemas", {}, async () => {
      const q = entradaProblemas.parse(bruto);
      return lectura<Omit<ProblemasAgrupadosUi, keyof SeccionUi>>(q.siteId, { grupos: [], abiertos: {} }, async ({ data }) => {
        const conteos = await data.seoIssues.groupCounts(q.siteId, q.gravedad === TODOS ? undefined : q.gravedad);
        const grupos = conteos
          .map((g) => {
            const def = checkDefinition(g.checkCode);
            return { checkCode: g.checkCode, severity: g.severity, titulo: def?.title ?? g.checkCode, advice: def?.advice ?? "", tipo: def?.tipo ?? "tecnico", abierto: g.abierto, resuelto: g.resuelto, ignorado: g.ignorado, total: g.total };
          })
          .sort((a, b) => (ORDEN_GRAVEDAD[a.severity] ?? 9) - (ORDEN_GRAVEDAD[b.severity] ?? 9) || b.abierto - a.abierto || a.titulo.localeCompare(b.titulo));
        return { grupos, abiertos: await data.seoIssues.openCounts(q.siteId) };
      });
    }),
  );

export type ProblemasGrupoUi = SeccionUi & { items: ProblemaUi[]; siguiente: string | null };
/** Los problemas de una comprobación concreta (un grupo), paginados por cursor y filtrados por estado. */
export const getProblemasGrupo = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ProblemasGrupoUi>("seo.problemas.grupo", {}, async () => {
      const q = entradaProblemasGrupo.parse(bruto);
      return lectura<Omit<ProblemasGrupoUi, keyof SeccionUi>>(q.siteId, { items: [], siguiente: null }, async ({ data }) => {
        const pagina = await data.seoIssues.list(q.siteId, {
          checkCode: q.checkCode,
          status: q.estado === TODOS ? undefined : q.estado,
          limit: 50,
          cursor: q.cursor,
        });
        return { items: pagina.items.map((i) => aProblemaUi(serializeIssue(i))), siguiente: pagina.nextCursor ?? null };
      });
    }),
  );

const ETIQUETA_GRAVEDAD_SERVIDOR: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };

export type ResultadoAccionProblema = { actualizados: number; hayMas: boolean };

/** Acción manual sobre un problema suelto (resolver, ignorar o deshacer). Solo gestores; el update es condicional al estado actual. */
export const cambiarEstadoProblema = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoAccionProblema>("seo.accion-problema", {}, async () => {
      const q = entradaAccionProblema.parse(bruto);
      const { data, userId } = await escritura(q.siteId);
      return data.seoIssues.cambiarEstado({ siteId: q.siteId, accion: q.accion, publicId: q.publicId, usuarioId: userId, now: new Date() });
    }),
  );

/** Acción por lote sobre un grupo (todos los abiertos de una comprobación), con tope de filas. */
export const cambiarEstadoGrupo = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoAccionProblema>("seo.accion-grupo", {}, async () => {
      const q = entradaAccionGrupo.parse(bruto);
      const { data, userId } = await escritura(q.siteId);
      return data.seoIssues.cambiarEstado({ siteId: q.siteId, accion: q.accion, checkCode: q.checkCode, usuarioId: userId, now: new Date() });
    }),
  );

/** Tope de la selección global: el mismo que el lote por grupo. */
const TOPE_SELECCION = 200;

const CODES_POR_TIPO = (tipo: string): string[] | undefined => (tipo === "contenido" || tipo === "tecnico" ? codesPorTipo(tipo) : undefined);

export type IdsProblemasUi = SeccionUi & { ids: string[]; fuera: number };

/** Ids de los problemas abiertos del filtro actual (para «seleccionar los N con este filtro»). Solo lectura. */
export const idsProblemasPorFiltro = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<IdsProblemasUi>("seo.ids-problemas", {}, async () => {
      const q = entradaIdsProblemas.parse(bruto);
      return lectura<Omit<IdsProblemasUi, keyof SeccionUi>>(q.siteId, { ids: [], fuera: 0 }, async ({ data }) => {
        const resultado = await data.seoIssues.idsAbiertos(q.siteId, {
          gravedad: q.gravedad === TODOS ? undefined : q.gravedad,
          checkCodes: CODES_POR_TIPO(q.tipo),
          tope: TOPE_SELECCION,
        });
        return resultado;
      });
    }),
  );

/** Acción masiva sobre una lista de ids: un cerrojo, un `UPDATE` acotado por espacio y web. Solo gestores. */
export const cambiarEstadoSeleccion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ actualizados: number }>("seo.accion-seleccion", {}, async () => {
      const q = entradaAccionSeleccion.parse(bruto);
      const { data, userId } = await escritura(q.siteId);
      return data.seoIssues.cambiarEstadoLista({ siteId: q.siteId, accion: q.accion, publicIds: q.ids, usuarioId: userId, now: new Date() });
    }),
  );

export type ContextoProblemasUi = SeccionUi & { markdown: string; incluidos: number; descartados: number };

/**
 * Contexto copiable de uno o varios problemas, generado en servidor: un solo camino para el detalle de un
 * problema y para la selección. Respeta el interruptor del módulo (`lectura`) y descarta los ids de otra web.
 */
export const contextoSeleccion = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ContextoProblemasUi>("seo.contexto", {}, async () => {
      const q = entradaContextoSeleccion.parse(bruto);
      return lectura<Omit<ContextoProblemasUi, keyof SeccionUi>>(q.siteId, { markdown: "", incluidos: 0, descartados: 0 }, async ({ data, comun }) => {
        const encontrados = await data.seoIssues.byPublicIds(q.siteId, q.ids);
        const porId = new Map(encontrados.map((i) => [i.publicId, i]));
        // Se respeta el orden pedido; lo que no esté (otra web, borrado) se descarta y se cuenta.
        const problemas: ProblemaContexto[] = q.ids
          .map((id) => porId.get(id))
          .filter((i) => i !== undefined)
          .map((i) => {
            const def = checkDefinition(i.checkCode);
            return {
              titulo: def?.title ?? i.checkCode,
              gravedad: ETIQUETA_GRAVEDAD_SERVIDOR[def?.severity ?? i.severity] ?? def?.severity ?? i.severity,
              tipo: def?.tipo ?? "tecnico",
              advice: def?.advice ?? "",
              url: i.url,
            };
          });
        return {
          markdown: construirContextoProblemas(problemas, { dominio: comun.web.domain, generadoEn: new Date() }),
          incluidos: problemas.length,
          descartados: q.ids.length - problemas.length,
        };
      });
    }),
  );

export type PlanAccionUi = SeccionUi & { tecnico: string; contenido: string; incluidos: { tecnico: number; contenido: number }; fuera: { tecnico: number; contenido: number } };

/**
 * Plan de acción en Markdown, generado en el servidor (la lectura pagina de 50 en 50 y el documento
 * necesita todos los abiertos). Agrupa por comprobación; las URL van en code span y truncadas. Solo lectura.
 */
export const generarPlanAccion = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<PlanAccionUi>("seo.plan-accion", {}, async () => {
      const q = entradaPlanAccion.parse(bruto);
      const vacio = { tecnico: "", contenido: "", incluidos: { tecnico: 0, contenido: 0 }, fuera: { tecnico: 0, contenido: 0 } };
      return lectura<Omit<PlanAccionUi, keyof SeccionUi>>(q.siteId, vacio, async (s) => planPorTipo(s.data, q.siteId, s.comun.web.domain, new Date(), await impresionesDelPlan({ workspaceId: s.workspaceId, siteId: q.siteId })));
    }),
  );

export interface CuentaSeoUi {
  puedeGestionar: boolean;
  configurada: boolean;
  login: string | null;
  enabled: boolean;
  estado: "activa" | "error" | "revocada" | null;
  saldoUsd: number | null;
  saldoLeidoEn: string | null;
  presupuestoUsd: number;
  gastadoUsd: number;
}
export const getSeoCuenta = createServerFn({ method: "GET" }).handler(() =>
  runUi<CuentaSeoUi>("seo.cuenta", {}, async () => {
    const sesion = await requireSesionConAlcance();
    const [cuenta, mes] = await Promise.all([getDataforseoState(dataforseoDeps(), sesion.workspaceId), createSeoBudget({ db: dataforseoDeps().db, workspaceId: sesion.workspaceId }).monthSummary()]);
    return {
      puedeGestionar: esGestorDeEspacio(sesion.role),
      configurada: cuenta.configurada,
      login: cuenta.login,
      enabled: cuenta.enabled,
      estado: cuenta.status,
      saldoUsd: cuenta.balanceUsd,
      saldoLeidoEn: cuenta.balanceCheckedAt?.toISOString() ?? null,
      presupuestoUsd: mes.budgetUsd,
      gastadoUsd: mes.committedUsd,
    };
  }),
);

export const anadirPalabrasClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ lineas: SeoLineResult[] }>("seo.anadir-palabras", {}, async () => {
      const q = entradaPalabras.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { lineas: await data.seoKeywords.addMany(q.siteId, q.texto) };
    }),
  );

export const quitarPalabraClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.quitar-palabra", {}, async () => {
      const q = entradaQuitarPalabra.parse(bruto);
      const { data } = await escritura(q.siteId);
      // Solo se desactiva una palabra de esta web: un identificador ajeno no existe.
      if (!(await data.seo.listKeywords(q.siteId)).some((k) => k.id === q.keywordId)) throw new SiteNotFoundError();
      await data.seo.deactivateKeyword(q.keywordId);
      return { quitada: true };
    }),
  );

export const solicitarAuditoria = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.solicitar-auditoria", {}, async () => {
      const q = entradaWebSeo.parse(bruto);
      const { data, userId, workspaceId } = await escritura(q.siteId);
      // Sin cuenta no se pide: la auditoría se quedaría en «solicitada» y fallaría después por falta de cuenta.
      const cuenta = await getDataforseoState(dataforseoDeps(), workspaceId);
      if (!cuentaDataforseoLista(cuenta)) throw new DataforseoAccountRequiredError();
      return serializeAudit(await data.seo.requestAudit(q.siteId, userId));
    }),
  );

export const guardarAjustesAuditoria = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.guardar-ajustes-auditoria", {}, async () => {
      const q = entradaAjustesAuditoria.parse(bruto);
      const { data } = await escritura(q.siteId);
      const ajustes = seoSiteSettingSchema.parse({ auditMode: q.auditMode, auditMaxPages: q.auditMaxPages, auditJavascript: q.auditJavascript });
      await data.seo.setSiteSetting(q.siteId, ajustes);
      return ajustes;
    }),
  );

/** Encola la lectura de los últimos 16 meses de Search Console (solo con conexión activa). */
export const rellenarSearchConsole = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.rellenar-search-console", {}, async () => {
      const q = entradaWebSeo.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { rangos: await requestSeoBackfill(data, q.siteId, new Date()) };
    }),
  );

export const guardarCuentaDataforseo = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.guardar-cuenta", {}, async () => {
      const sesion = await gestorDeEspacio();
      const datos = dataforseoAccountInputSchema.parse(bruto);
      const estado = await saveDataforseoAccount(dataforseoDeps(), { workspaceId: sesion.workspaceId, userId: sesion.userId, login: datos.login, password: datos.password });
      return { login: estado.login };
    }),
  );

export const quitarCuentaDataforseo = createServerFn({ method: "POST" }).handler(() =>
  runUi("seo.quitar-cuenta", {}, async () => {
    const sesion = await gestorDeEspacio();
    await removeDataforseoAccount(dataforseoDeps(), sesion.workspaceId);
    return { quitada: true };
  }),
);

/** Dependencias de la cuenta de las APIs públicas de Google: la misma base y transporte que las de OAuth. */
function depsCuentaGoogle(): GooglePublicDeps {
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport };
}

let limiterCuentasGoogle: ReturnType<typeof createRateLimiter> | undefined;
const limiterDeCuentasGoogle = () => (limiterCuentasGoogle ??= createRateLimiter({ db: getGoogleDeps().oauth.db }));

/** Estado de la cuenta de Google en Integraciones: si hay clave y cuándo se verificó. Nunca la clave. */
export const getEstadoCuentaGoogle = createServerFn({ method: "POST" }).handler(() =>
  runUi("seo.google-estado", {}, async () => {
    const sesion = await requireSesionConAlcance();
    const estado = await getGoogleAccountState(depsCuentaGoogle(), sesion.workspaceId);
    return { ...estado, puedeGestionar: esGestorDeEspacio(sesion.role) };
  }),
);

/** Guarda la clave tras verificarla contra CrUX. Cada guardar gasta una verificación: lleva límite. */
export const guardarCuentaGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.google-guardar", {}, async () => {
      const sesion = await gestorDeEspacio();
      const decision = await limiterDeCuentasGoogle().consume(`google-public:usuario:${sesion.userId}`, GOOGLE_PUBLIC_SAVE_USER_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      const datos = googleAccountInputSchema.parse(bruto);
      const estado = await saveGoogleAccount(depsCuentaGoogle(), { workspaceId: sesion.workspaceId, userId: sesion.userId, apiKey: datos.apiKey });
      return estado;
    }),
  );

export const quitarCuentaGoogle = createServerFn({ method: "POST" }).handler(() =>
  runUi("seo.google-quitar", {}, async () => {
    const sesion = await gestorDeEspacio();
    await removeGoogleAccount(depsCuentaGoogle(), sesion.workspaceId);
    return { quitada: true };
  }),
);

export const guardarPresupuestoSeo = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("seo.guardar-presupuesto", {}, async () => {
      const q = entradaPresupuesto.parse(bruto);
      const sesion = await gestorDeEspacio();
      const ajustes = await sesion.data.settings.setSeoMonthlyBudgetUsd(seoBudgetSchema.parse(q.presupuesto));
      return { presupuestoUsd: ajustes.seoMonthlyBudgetUsd };
    }),
  );

/** Ayudantes compartidos con las server functions de Search Console. */
export const compartidos = createServerOnlyFn(() => ({ dataforseoDeps, depsCuentaGoogle, escritura, fechaMadrid, limiterDeCuentasGoogle, seccion }));
