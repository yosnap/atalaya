import type { GananciasData } from "../../../shared/ganancias";
import type { EstadoInformeGsc } from "../../../shared/search-console-ui";
import { calcularPeriodos } from "../../sources/search-console/periodos";
import { esErrorDeLimite, lector, MENSAJES, mensajeDeError, propiedadDe, type InformeDeps } from "../gsc-informe";
import { calcularGanancias } from "./index";

type Ids = { workspaceId: string; siteId: string };
export type ResultadoLecturaGanancias = { estado: EstadoInformeGsc; mensaje: string | null; ganancias: GananciasData | null };

/**
 * Ganancias rápidas: los últimos 28 días frente a los 28 anteriores, por consulta y por página, con las lecturas
 * cacheadas de 12 horas de Search Console y el cruce consulta x página del periodo actual. Solo lee Search Console (gratuita): no pasa por la reserva de gasto.
 */
export async function gananciasRapidas(deps: InformeDeps, ids: Ids, ahora: () => Date = () => new Date()): Promise<ResultadoLecturaGanancias> {
  const periodos = calcularPeriodos("28d", ahora());
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return { estado: "sin-conexion", mensaje: MENSAJES["sin-conexion"], ganancias: null };
  if (!periodos.anterior) return { estado: "ok", mensaje: "Todavía no hay un periodo anterior comparable.", ganancias: null };
  const acciones = lector(deps, ids, propiedad, ahora);
  const anterior = periodos.anterior;
  try {
    const [consultasActual, consultasPrevio, paginasActual, paginasPrevio, cruceActual] = await Promise.all([
      acciones.leerCompleta(periodos.actual, ["query"]),
      acciones.leerCompleta(anterior, ["query"]),
      acciones.leerCompleta(periodos.actual, ["page"]),
      acciones.leerCompleta(anterior, ["page"]),
      acciones.leerCompleta(periodos.actual, ["query", "page"]),
    ]);
    return {
      estado: "ok",
      mensaje: null,
      ganancias: {
        periodo: periodos.actual,
        anterior,
        truncado: acciones.truncado,
        vistas: calcularGanancias({
          consultas: { actual: consultasActual.filas, previo: consultasPrevio.filas, actualTruncado: consultasActual.truncado, previoTruncado: consultasPrevio.truncado },
          paginas: { actual: paginasActual.filas, previo: paginasPrevio.filas, actualTruncado: paginasActual.truncado, previoTruncado: paginasPrevio.truncado },
          cruce: { actual: cruceActual.filas, truncado: cruceActual.truncado },
        }),
      },
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.ganancias.lectura_fallida", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer las ganancias rápidas");
    return { estado: "error", mensaje: mensajeDeError(error), ganancias: null };
  }
}
