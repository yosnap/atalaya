import type { Logger } from "pino";
import { normalizeKeyword } from "../../shared/seo";
import { patronPaginaGsc } from "../../shared/rastreador-gsc";
import { TOPE_CONSULTAS_PAGINA, type ConsultasDePaginaUi } from "../../shared/rastreador-ui";
import {
  GSC_FILAS_POR_PAGINA,
  GSC_PAGINAS_CONSULTA_MAX,
  GSC_TIPO_BUSQUEDA_API,
  parsearFiltros,
  type CambiosBusquedasData,
  type EntradaInformeSearchConsole,
  type EstadoInformeGsc,
  type FilaInformeGsc,
  type GscPestana,
  type GscRango,
  type GscTipoBusqueda,
  type InformeSearchConsoleUi,
  type MetricasGsc,
  type PaginasDeConsultaUi,
} from "../../shared/search-console-ui";
import { AuthExpiredError, NotFoundError, QuotaExceededError } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { calcularPeriodos, inicioDeTramo, type PeriodosGsc } from "../sources/search-console/periodos";
import { queryResponseSchema } from "../sources/search-console/queries";
import { callGscForSeo, findGscProperty, type GscProperty, type GscSeoDeps } from "../sources/search-console/seo-client";
import { clasificarCambios, MINIMO_IMPRESIONES } from "./cambios-busquedas";
import { agruparPor, aplicarFiltros, dimensionesDeFiltros, ordenarFilas, serieDiaria, totalesDe, type FilaCruda } from "./gsc-agregacion";
import { claveCache, dimensionesDeClave, ErrorCacheGsc, leerConCache, leerVigentesDelPeriodo, prefijoCache, type LecturaCruda, type TipoApiGsc } from "./gsc-cache";
import { leerEnriquecimientos, normalizarConsulta } from "./gsc-enriquecimiento";

/** Filas máximas por petición a Search Console. */
export const GSC_FILAS_MAXIMAS = 25_000;

export interface InformeDeps extends GscSeoDeps {
  db: Database;
  logger: Logger;
  /**
   * Se llama justo antes de cada lectura real a Google (nunca con un acierto de caché). Si lanza, el informe falla con
   * ese error: así el límite de peticiones solo cuenta lo que sale a Google.
   */
  antesDeGoogle?: () => Promise<void>;
}

type Ids = { workspaceId: string; siteId: string };
export type CuerpoInforme = Omit<InformeSearchConsoleUi, "web" | "moduloActivo" | "puedeGestionar">;

const DIMENSION_DE_PESTANA: Partial<Record<GscPestana, string>> = { consultas: "query", paginas: "page", paises: "country", dispositivos: "device", apariencia: "searchAppearance" };

export const MENSAJES: Record<Exclude<EstadoInformeGsc, "ok">, string> = {
  "sin-conexion": "Esta web no tiene Search Console conectada. Conéctala en Conexiones para ver aquí las búsquedas.",
  "modulo-apagado": "El módulo de SEO está apagado en esta web.",
  error: "No se ha podido leer Search Console.",
};

/** Acotaciones de una lectura: tipo de búsqueda y, si procede, una consulta exacta. */
interface OpcionesLectura {
  tipo: TipoApiGsc;
  consulta?: string;
  pagina?: string;
  /** Filas que se piden a Google (por defecto el máximo). Las lecturas acotadas a una URL piden solo las que se van a enseñar. */
  limite?: number;
}

/** Una lectura a Google: una sola petición de hasta 25.000 filas, ordenadas por clics (la API no ordena de otro modo). */
async function pedirGoogle(deps: InformeDeps, ids: Ids, propiedad: GscProperty, periodo: { from: string; to: string }, dimensiones: readonly string[], opciones: OpcionesLectura): Promise<LecturaCruda> {
  await deps.antesDeGoogle?.();
  const cuerpo = {
    startDate: periodo.from,
    endDate: periodo.to,
    ...(dimensiones.length > 0 ? { dimensions: dimensiones } : {}),
    type: opciones.tipo,
    dataState: "final",
    rowLimit: opciones.limite ?? GSC_FILAS_MAXIMAS,
    ...(opciones.consulta !== undefined ? { dimensionFilterGroups: [{ groupType: "and", filters: [{ dimension: "query", operator: "equals", expression: opciones.consulta }] }] } : {}),
    ...(opciones.pagina !== undefined ? { dimensionFilterGroups: [{ groupType: "and", filters: [{ dimension: "page", operator: "includingRegex", expression: opciones.pagina }] }] } : {}),
  };
  const json = await callGscForSeo(deps, ids, propiedad.accountId, {
    url: `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propiedad.site)}/searchAnalytics/query`,
    method: "POST",
    body: cuerpo,
  });
  const valido = queryResponseSchema.parse(json);
  const filas: FilaCruda[] = valido.rows.map((r) => ({ keys: r.keys, clicks: r.clicks, impressions: r.impressions, position: r.position ?? 0 }));
  return { filas, truncado: filas.length >= (opciones.limite ?? GSC_FILAS_MAXIMAS) };
}

export function lector(deps: InformeDeps, ids: Ids, propiedad: GscProperty, ahora: () => Date, tipoBusqueda: GscTipoBusqueda = "web") {
  const tipo = GSC_TIPO_BUSQUEDA_API[tipoBusqueda];
  let truncado = false;
  return {
    /** Lee una lectura cruda (caché o Google) y deja constancia de si venía truncada. */
    async leerCompleta(periodo: { from: string; to: string }, dimensiones: readonly string[], consulta?: string, pagina?: string, limite?: number): Promise<LecturaCruda> {
      const opciones: OpcionesLectura = { tipo, ...(consulta === undefined ? {} : { consulta }), ...(pagina === undefined ? {} : { pagina }), ...(limite === undefined ? {} : { limite }) };
      const lectura = await leerConCache(deps.db, ids, claveCache(propiedad, periodo, dimensiones, opciones), () => pedirGoogle(deps, ids, propiedad, periodo, dimensiones, opciones), ahora);
      if (lectura.truncado) truncado = true;
      return lectura;
    },
    async leer(periodo: { from: string; to: string }, dimensiones: readonly string[]): Promise<FilaCruda[]> {
      return (await this.leerCompleta(periodo, dimensiones)).filas;
    },
    get truncado() {
      return truncado;
    },
  };
}

function vacio(estado: EstadoInformeGsc, mensaje: string | null, periodos: PeriodosGsc | null, entrada: EntradaInformeSearchConsole): CuerpoInforme {
  return {
    estado,
    mensaje: mensaje ?? (estado === "ok" ? null : MENSAJES[estado]),
    periodo: periodos ? periodos.actual : null,
    anterior: periodos?.anterior ?? null,
    granularidad: periodos?.granularidad ?? "diaria",
    totales: null,
    serie: [],
    filas: [],
    totalFilas: 0,
    pagina: entrada.pagina,
    truncado: false,
    truncadoSerie: false,
    filtrosIgnorados: false,
    puedeEnriquecer: false,
  };
}

/** Mensaje claro para cada fallo de Google; el detalle técnico va al registro. */
export function mensajeDeError(error: unknown): string {
  if (error instanceof AuthExpiredError) return "El acceso a Search Console ha caducado o se ha revocado. Vuelve a conectarla en Conexiones.";
  if (error instanceof ErrorCacheGsc) return "No se ha podido guardar ni leer la copia de Search Console en la base de datos. Prueba de nuevo en unos minutos.";
  if (error instanceof QuotaExceededError) return "Google ha limitado las peticiones a Search Console. Prueba de nuevo en unos minutos.";
  return "Google no ha respondido a la lectura de Search Console. Prueba de nuevo en unos minutos.";
}

/** El límite de peticiones lo lanza el gancho `antesDeGoogle` desde la capa del panel y debe llegar al usuario tal cual, no como «error de lectura». */
export function esErrorDeLimite(error: unknown): boolean {
  return error instanceof Error && error.name === "LimitePeticionesError";
}

/** Propiedad conectada o `null` si no hay (distinto de un fallo de lectura). */
export async function propiedadDe(deps: InformeDeps, ids: Ids): Promise<GscProperty | null> {
  try {
    return await findGscProperty(deps, ids);
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/**
 * Informe de Search Console de una web: serie, totales con comparación frente al periodo anterior y la tabla de la
 * pestaña elegida. Lee de Google solo lo que no está en la caché de 12 horas; filtros, orden y página se aplican
 * después sobre la lectura cruda.
 */
export async function informeSearchConsole(deps: InformeDeps, data: WorkspaceData, ids: Ids, entrada: EntradaInformeSearchConsole, ahora: () => Date = () => new Date()): Promise<CuerpoInforme> {
  const periodos = calcularPeriodos(entrada.rango, ahora(), entrada.granularidad);
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return vacio("sin-conexion", null, periodos, entrada);
  const acciones = lector(deps, ids, propiedad, ahora, entrada.tipoBusqueda);
  try {
    const apariencia = entrada.pestana === "apariencia";
    const filtros = apariencia ? [] : parsearFiltros(entrada.filtro);
    const dimsFiltro = dimensionesDeFiltros(filtros);
    const conFiltros = filtros.length > 0;

    // Serie y totales: si alguna de estas lecturas llega truncada, los KPI y la gráfica quedan por debajo de lo real.
    let truncadoSerie = false;
    const leerSerie = async (periodo: { from: string; to: string }, dims: readonly string[]): Promise<FilaCruda[]> => {
      const lectura = await acciones.leerCompleta(periodo, dims);
      if (lectura.truncado) truncadoSerie = true;
      return lectura.filas;
    };
    const dimsSerie = ["date", ...dimsFiltro];
    const filasSerie = aplicarFiltros(await leerSerie(periodos.actual, dimsSerie), dimsSerie, filtros);
    const tramo = periodos.granularidad === "semanal" ? (f: string) => inicioDeTramo(f, periodos.actual.from) : undefined;
    const serie = serieDiaria(filasSerie, 0, tramo);

    const totalesDePeriodo = async (periodo: { from: string; to: string }, desdeSerie?: FilaCruda[]): Promise<MetricasGsc> => {
      if (desdeSerie) return totalesDe(desdeSerie);
      const filas = await leerSerie(periodo, dimsFiltro);
      return totalesDe(aplicarFiltros(filas, dimsFiltro, filtros));
    };
    const actual = conFiltros ? await totalesDePeriodo(periodos.actual, filasSerie) : await totalesDePeriodo(periodos.actual);
    const anterior = periodos.anterior ? await totalesDePeriodo(periodos.anterior) : null;

    let agrupadas;
    if (entrada.pestana === "fechas") {
      agrupadas = agruparPor(filasSerie, 0);
    } else {
      const dimTab = DIMENSION_DE_PESTANA[entrada.pestana]!;
      const dims = [...new Set([dimTab, ...dimsFiltro])];
      const filas = aplicarFiltros(await acciones.leer(periodos.actual, dims), dims, filtros);
      agrupadas = agruparPor(filas, dims.indexOf(dimTab));
    }
    const ordenadas = ordenarFilas(agrupadas, entrada.orden);
    if (entrada.pestana === "fechas" && entrada.orden === "nombre") ordenadas.reverse();
    const pagina = Math.min(entrada.pagina, Math.max(1, Math.ceil(ordenadas.length / GSC_FILAS_POR_PAGINA)));
    const visibles = ordenadas.slice((pagina - 1) * GSC_FILAS_POR_PAGINA, pagina * GSC_FILAS_POR_PAGINA);

    const esConsultas = entrada.pestana === "consultas";
    const [seguidas, enriquecimientos] = esConsultas
      ? await Promise.all([data.seo.listKeywords(ids.siteId), leerEnriquecimientos(deps.db, ids, visibles.map((f) => f.clave), ahora())])
      : [[], new Map()];
    const enSeguimiento = new Set(seguidas.map((k) => normalizeKeyword(k.keyword)));
    const filas: FilaInformeGsc[] = visibles.map((f) => ({
      ...f,
      enriquecimiento: enriquecimientos.get(f.clave) ?? null,
      enSeguimiento: esConsultas && enSeguimiento.has(normalizeKeyword(f.clave)),
    }));
    return {
      estado: "ok",
      mensaje: null,
      periodo: periodos.actual,
      anterior: periodos.anterior,
      granularidad: periodos.granularidad,
      totales: { actual, anterior },
      serie,
      filas,
      totalFilas: ordenadas.length,
      pagina,
      truncado: acciones.truncado,
      truncadoSerie,
      filtrosIgnorados: apariencia && parsearFiltros(entrada.filtro).length > 0,
      puedeEnriquecer: esConsultas,
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.search_console.informe_fallido", workspaceId: ids.workspaceId, siteId: ids.siteId, rango: entrada.rango, pestana: entrada.pestana, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudo leer el informe de Search Console");
    return vacio("error", mensajeDeError(error), periodos, entrada);
  }
}

/** Cambios en búsquedas: los últimos 28 días frente a los 28 anteriores, clasificados con `clasificarCambios`. */
export async function cambiosBusquedas(deps: InformeDeps, ids: Ids, ahora: () => Date = () => new Date(), tipoBusqueda: GscTipoBusqueda = "web"): Promise<{ estado: EstadoInformeGsc; mensaje: string | null; cambios: CambiosBusquedasData | null }> {
  const periodos = calcularPeriodos("28d", ahora());
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return { estado: "sin-conexion", mensaje: MENSAJES["sin-conexion"], cambios: null };
  if (!periodos.anterior) return { estado: "ok", mensaje: "Todavía no hay un periodo anterior comparable.", cambios: null };
  const acciones = lector(deps, ids, propiedad, ahora, tipoBusqueda);
  try {
    const [actual, previo] = await Promise.all([acciones.leerCompleta(periodos.actual, ["query"]), acciones.leerCompleta(periodos.anterior, ["query"])]);
    const aConsulta = (f: FilaCruda) => ({ consulta: f.keys[0] ?? "", impresiones: f.impressions, posicion: f.position });
    // Con el periodo anterior truncado, una consulta que falta en él puede ser solo cola cortada: no se da por nueva.
    const nuevasNoFiables = previo.truncado;
    return {
      estado: "ok",
      mensaje: null,
      cambios: {
        periodo: periodos.actual,
        anterior: periodos.anterior,
        minimoImpresiones: MINIMO_IMPRESIONES,
        truncado: actual.truncado || previo.truncado,
        nuevasNoFiables,
        grupos: clasificarCambios(actual.filas.map(aConsulta), previo.filas.map(aConsulta), MINIMO_IMPRESIONES, { sinNuevas: nuevasNoFiables }),
      },
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.search_console.cambios_fallidos", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer los cambios en búsquedas");
    return { estado: "error", mensaje: mensajeDeError(error), cambios: null };
  }
}

/**
 * Consultas que esta web conoce para el rango: las de las lecturas vigentes de la caché del periodo (cualquier
 * combinación de dimensiones que incluya `query`). Devuelve la consulta normalizada y su forma original. Es lo que
 * limita «Enriquecer» a consultas de la propia web: nada se lee de Google ni se escribe.
 */
export async function consultasConocidas(deps: InformeDeps, ids: Ids, rango: EntradaInformeSearchConsole["rango"], ahora: () => Date = () => new Date()): Promise<Map<string, string>> {
  const conocidas = new Map<string, string>();
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return conocidas;
  const periodos = calcularPeriodos(rango, ahora());
  for (const { clave, lectura } of await leerVigentesDelPeriodo(deps.db, ids, prefijoCache(propiedad, periodos.actual), ahora())) {
    const dims = dimensionesDeClave(clave.slice(prefijoCache(propiedad, periodos.actual).length));
    const indice = dims.indexOf("query");
    if (indice < 0) continue;
    for (const fila of lectura.filas) {
      const consulta = fila.keys[indice];
      const normalizada = consulta ? normalizarConsulta(consulta) : null;
      if (consulta && normalizada && !conocidas.has(normalizada)) conocidas.set(normalizada, consulta);
    }
  }
  return conocidas;
}

/**
 * URL que posicionan una consulta en el rango y el tipo de búsqueda del informe: lectura con dimensión `page` y filtro
 * `query` igual a la consulta, con la misma caché de 12 horas y el mismo límite por usuario que el resto. Solo se
 * aceptan consultas que la web ya conoce por su caché (las de la tabla): así una consulta inventada no sale a Google ni
 * desplaza lecturas útiles del tope de la caché.
 */
export async function paginasDeConsulta(
  deps: InformeDeps,
  ids: Ids,
  entrada: { rango: GscRango; tipoBusqueda: GscTipoBusqueda; consulta: string },
  ahora: () => Date = () => new Date(),
): Promise<Omit<PaginasDeConsultaUi, "web" | "moduloActivo" | "puedeGestionar">> {
  const vacio = (estado: EstadoInformeGsc, mensaje: string | null) => ({ estado, mensaje, consulta: entrada.consulta, paginas: [], hayMas: false });
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return vacio("sin-conexion", MENSAJES["sin-conexion"]);
  const conocidas = await consultasConocidas(deps, ids, entrada.rango, ahora);
  const original = conocidas.get(normalizarConsulta(entrada.consulta));
  if (original === undefined) return vacio("ok", "Esa consulta no aparece en la lectura de este rango. Cierra el panel y vuelve a abrirlo desde la tabla de consultas.");
  const periodos = calcularPeriodos(entrada.rango, ahora());
  try {
    const lectura = await lector(deps, ids, propiedad, ahora, entrada.tipoBusqueda).leerCompleta(periodos.actual, ["page"], original);
    const ordenadas = ordenarFilas(agruparPor(lectura.filas, 0), "clics");
    return {
      estado: "ok",
      mensaje: null,
      consulta: original,
      paginas: ordenadas.slice(0, GSC_PAGINAS_CONSULTA_MAX).map(({ clave, clics, impresiones, ctr, posicion }) => ({ url: clave, clics, impresiones, ctr, posicion })),
      hayMas: lectura.truncado || ordenadas.length > GSC_PAGINAS_CONSULTA_MAX,
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.search_console.paginas_consulta_fallidas", workspaceId: ids.workspaceId, siteId: ids.siteId, rango: entrada.rango, tipoBusqueda: entrada.tipoBusqueda, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer las páginas de la consulta");
    return vacio("error", mensajeDeError(error));
  }
}

/**
 * Consultas con las que una página rastreada recibe impresiones en Search Console (últimos 28 días, búsqueda web).
 * Si la URL no pertenece a la propiedad conectada no se pide nada a Google y se dice con claridad; «sin datos» y
 * «fuera de la propiedad» son respuestas distintas.
 */
export async function consultasDePagina(
  deps: InformeDeps,
  ids: Ids,
  entrada: { url: string; tipoBusqueda?: GscTipoBusqueda },
  ahora: () => Date = () => new Date(),
): Promise<Omit<ConsultasDePaginaUi, "web" | "moduloActivo" | "puedeGestionar">> {
  const vacio = (estado: EstadoInformeGsc, mensaje: string | null, enPropiedad = true) => ({ estado, mensaje, url: entrada.url, enPropiedad, consultas: [], hayMas: false });
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return vacio("sin-conexion", MENSAJES["sin-conexion"]);
  const patron = patronPaginaGsc(entrada.url, propiedad.site);
  if (patron.estado === "url-invalida") return vacio("ok", "Esta URL no es una dirección http o https que Search Console pueda consultar.", false);
  if (patron.estado === "fuera-de-propiedad") return vacio("ok", "Esta URL no pertenece a la propiedad de Search Console conectada, así que Google no tiene datos para ella.", false);
  const periodos = calcularPeriodos("28d", ahora());
  try {
    const lectura = await lector(deps, ids, propiedad, ahora, entrada.tipoBusqueda ?? "web").leerCompleta(periodos.actual, ["query"], undefined, patron.regex, TOPE_CONSULTAS_PAGINA + 1);
    const ordenadas = ordenarFilas(agruparPor(lectura.filas, 0), "clics");
    return {
      estado: "ok",
      mensaje: null,
      url: entrada.url,
      enPropiedad: true,
      consultas: ordenadas.slice(0, TOPE_CONSULTAS_PAGINA).map(({ clave, clics, impresiones, ctr, posicion }) => ({ consulta: clave, clics, impresiones, ctr, posicion })),
      hayMas: lectura.truncado || ordenadas.length > TOPE_CONSULTAS_PAGINA,
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.search_console.consultas_pagina_fallidas", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer las consultas de la página");
    return vacio("error", mensajeDeError(error));
  }
}
