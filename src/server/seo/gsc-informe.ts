import type { Logger } from "pino";
import { normalizeKeyword } from "../../shared/seo";
import {
  GSC_FILAS_POR_PAGINA,
  parsearFiltros,
  type CambiosBusquedasData,
  type EntradaInformeSearchConsole,
  type EstadoInformeGsc,
  type FilaInformeGsc,
  type GscPestana,
  type InformeSearchConsoleUi,
  type MetricasGsc,
} from "../../shared/search-console-ui";
import { AuthExpiredError, NotFoundError, QuotaExceededError } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { calcularPeriodos, inicioDeTramo, type PeriodosGsc } from "../sources/search-console/periodos";
import { queryResponseSchema } from "../sources/search-console/queries";
import { callGscForSeo, findGscProperty, type GscProperty, type GscSeoDeps } from "../sources/search-console/seo-client";
import { clasificarCambios, MINIMO_IMPRESIONES } from "./cambios-busquedas";
import { agruparPor, aplicarFiltros, dimensionesDeFiltros, ordenarFilas, serieDiaria, totalesDe, type FilaCruda } from "./gsc-agregacion";
import { claveCache, leerConCache, type LecturaCruda } from "./gsc-cache";
import { leerEnriquecimientos } from "./gsc-enriquecimiento";

/** Filas máximas por petición a Search Console. */
export const GSC_FILAS_MAXIMAS = 25_000;

export interface InformeDeps extends GscSeoDeps {
  db: Database;
  logger: Logger;
}

type Ids = { workspaceId: string; siteId: string };
export type CuerpoInforme = Omit<InformeSearchConsoleUi, "web" | "moduloActivo" | "puedeGestionar">;

const DIMENSION_DE_PESTANA: Partial<Record<GscPestana, string>> = { consultas: "query", paginas: "page", paises: "country", dispositivos: "device", apariencia: "searchAppearance" };

const MENSAJES: Record<Exclude<EstadoInformeGsc, "ok">, string> = {
  "sin-conexion": "Esta web no tiene Search Console conectada. Conéctala en Conexiones para ver aquí las búsquedas.",
  "modulo-apagado": "El módulo de SEO está apagado en esta web.",
  error: "No se ha podido leer Search Console.",
};

/** Una lectura a Google: una sola petición de hasta 25.000 filas, ordenadas por clics (la API no ordena de otro modo). */
async function pedirGoogle(deps: InformeDeps, ids: Ids, propiedad: GscProperty, periodo: { from: string; to: string }, dimensiones: readonly string[]): Promise<LecturaCruda> {
  const cuerpo = { startDate: periodo.from, endDate: periodo.to, ...(dimensiones.length > 0 ? { dimensions: dimensiones } : {}), type: "web", dataState: "final", rowLimit: GSC_FILAS_MAXIMAS };
  const json = await callGscForSeo(deps, ids, propiedad.accountId, {
    url: `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propiedad.site)}/searchAnalytics/query`,
    method: "POST",
    body: cuerpo,
  });
  const valido = queryResponseSchema.parse(json);
  const filas: FilaCruda[] = valido.rows.map((r) => ({ keys: r.keys, clicks: r.clicks, impressions: r.impressions, position: r.position ?? 0 }));
  return { filas, truncado: filas.length >= GSC_FILAS_MAXIMAS };
}

function lector(deps: InformeDeps, ids: Ids, propiedad: GscProperty, ahora: () => Date) {
  let truncado = false;
  return {
    async leer(periodo: { from: string; to: string }, dimensiones: readonly string[]): Promise<FilaCruda[]> {
      const lectura = await leerConCache(deps.db, ids, claveCache(periodo, dimensiones), () => pedirGoogle(deps, ids, propiedad, periodo, dimensiones), ahora);
      if (lectura.truncado) truncado = true;
      return lectura.filas;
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
    filtrosIgnorados: false,
    puedeEnriquecer: false,
  };
}

/** Mensaje claro para cada fallo de Google; el detalle técnico va al registro. */
function mensajeDeError(error: unknown): string {
  if (error instanceof AuthExpiredError) return "El acceso a Search Console ha caducado o se ha revocado. Vuelve a conectarla en Conexiones.";
  if (error instanceof QuotaExceededError) return "Google ha limitado las peticiones a Search Console. Prueba de nuevo en unos minutos.";
  return "Google no ha respondido a la lectura de Search Console. Prueba de nuevo en unos minutos.";
}

/** Propiedad conectada o `null` si no hay (distinto de un fallo de lectura). */
async function propiedadDe(deps: InformeDeps, ids: Ids): Promise<GscProperty | null> {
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
  const acciones = lector(deps, ids, propiedad, ahora);
  try {
    const apariencia = entrada.pestana === "apariencia";
    const filtros = apariencia ? [] : parsearFiltros(entrada.filtro);
    const dimsFiltro = dimensionesDeFiltros(filtros);
    const conFiltros = filtros.length > 0;

    const dimsSerie = ["date", ...dimsFiltro];
    const filasSerie = aplicarFiltros(await acciones.leer(periodos.actual, dimsSerie), dimsSerie, filtros);
    const tramo = periodos.granularidad === "semanal" ? (f: string) => inicioDeTramo(f, periodos.actual.from) : undefined;
    const serie = serieDiaria(filasSerie, 0, tramo);

    const totalesDePeriodo = async (periodo: { from: string; to: string }, desdeSerie?: FilaCruda[]): Promise<MetricasGsc> => {
      if (desdeSerie) return totalesDe(desdeSerie);
      const filas = await acciones.leer(periodo, dimsFiltro);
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
      filtrosIgnorados: apariencia && parsearFiltros(entrada.filtro).length > 0,
      puedeEnriquecer: esConsultas,
    };
  } catch (error) {
    deps.logger.error({ evento: "seo.search_console.informe_fallido", workspaceId: ids.workspaceId, siteId: ids.siteId, rango: entrada.rango, pestana: entrada.pestana, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudo leer el informe de Search Console");
    return vacio("error", mensajeDeError(error), periodos, entrada);
  }
}

/** Cambios en búsquedas: los últimos 28 días frente a los 28 anteriores, clasificados con `clasificarCambios`. */
export async function cambiosBusquedas(deps: InformeDeps, ids: Ids, ahora: () => Date = () => new Date()): Promise<{ estado: EstadoInformeGsc; mensaje: string | null; cambios: CambiosBusquedasData | null }> {
  const periodos = calcularPeriodos("28d", ahora());
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return { estado: "sin-conexion", mensaje: MENSAJES["sin-conexion"], cambios: null };
  if (!periodos.anterior) return { estado: "ok", mensaje: "Todavía no hay un periodo anterior comparable.", cambios: null };
  const acciones = lector(deps, ids, propiedad, ahora);
  try {
    const [actual, previo] = await Promise.all([acciones.leer(periodos.actual, ["query"]), acciones.leer(periodos.anterior, ["query"])]);
    const aConsulta = (f: FilaCruda) => ({ consulta: f.keys[0] ?? "", impresiones: f.impressions, posicion: f.position });
    return {
      estado: "ok",
      mensaje: null,
      cambios: {
        periodo: periodos.actual,
        anterior: periodos.anterior,
        minimoImpresiones: MINIMO_IMPRESIONES,
        truncado: acciones.truncado,
        grupos: clasificarCambios(actual.map(aConsulta), previo.map(aConsulta)),
      },
    };
  } catch (error) {
    deps.logger.error({ evento: "seo.search_console.cambios_fallidos", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer los cambios en búsquedas");
    return { estado: "error", mensaje: mensajeDeError(error), cambios: null };
  }
}
