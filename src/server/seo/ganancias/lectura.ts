import { UMBRALES, type GananciasData } from "../../../shared/ganancias";
import type { EstadoInformeGsc } from "../../../shared/search-console-ui";
import { calcularPeriodos } from "../../sources/search-console/periodos";
import { esErrorDeLimite, lector, MENSAJES, mensajeDeError, propiedadDe, type InformeDeps } from "../gsc-informe";
import { claveUrl } from "./cruces";
import { calcularGanancias } from "./index";
import type { PaginaRastreo } from "./rastreo";

type Ids = { workspaceId: string; siteId: string };
export type ResultadoLecturaGanancias = { estado: EstadoInformeGsc; mensaje: string | null; ganancias: GananciasData | null };

/** Inventario de enlaces internos del último rastreo con detalle, por URL normalizada; `null` si la web no tiene rastreo. */
async function inventarioEnlaces(deps: InformeDeps, ids: Ids): Promise<{ entrantes: Map<string, number>; paginas: PaginaRastreo[]; fecha: string | null; incompleto: boolean } | null> {
  const rastreo = await deps.getData(ids.workspaceId).crawler.enlacesEntrantes(ids.siteId);
  if (!rastreo) return null;
  const entrantes = new Map<string, number>();
  for (const p of rastreo.paginas) {
    // Solo las páginas indexables por respuesta (2xx y sin canónica a otra URL) cuentan para los enlaces internos.
    if (p.estado === null || p.estado < 200 || p.estado > 299 || p.canonica === "otra") continue;
    const clave = claveUrl(p.url);
    if (clave !== null) entrantes.set(clave, Math.max(entrantes.get(clave) ?? 0, p.entrantes));
  }
  return { entrantes, paginas: rastreo.paginas.map((p) => ({ url: p.url, estado: p.estado, destino: p.destino, entrantes: p.entrantes, canonica: p.canonica })), fecha: rastreo.finishedAt ? rastreo.finishedAt.toISOString() : null, incompleto: rastreo.incompleto };
}

/** Lee el inventario con su propio manejo de errores: si falla, solo la vista de enlaces lo nota. */
async function inventarioAislado(deps: InformeDeps, ids: Ids): Promise<{ inventario: Awaited<ReturnType<typeof inventarioEnlaces>>; error: boolean }> {
  try {
    return { inventario: await inventarioEnlaces(deps, ids), error: false };
  } catch (error) {
    deps.logger.error({ evento: "seo.ganancias.inventario_enlaces_fallido", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudo leer el inventario de enlaces del rastreo");
    return { inventario: null, error: true };
  }
}

/**
 * Ganancias rápidas: los últimos 28 días frente a los 28 anteriores, por consulta y por página, con las lecturas
 * cacheadas de 12 horas de Search Console. El cruce consulta x página del periodo actual solo se lee con `conCruce` (cuando la vista activa es de cruce); `conEnlaces` lee el inventario del último rastreo (vistas que cruzan con el rastreador). Solo lee Search Console (gratuita): no pasa por la reserva de gasto.
 */
export async function gananciasRapidas(deps: InformeDeps, ids: Ids, ahora: () => Date = () => new Date(), conCruce = true, conEnlaces = false): Promise<ResultadoLecturaGanancias> {
  const periodos = calcularPeriodos("28d", ahora());
  const propiedad = await propiedadDe(deps, ids);
  if (!propiedad) return { estado: "sin-conexion", mensaje: MENSAJES["sin-conexion"], ganancias: null };
  if (!periodos.anterior) return { estado: "ok", mensaje: "Todavía no hay un periodo anterior comparable.", ganancias: null };
  const acciones = lector(deps, ids, propiedad, ahora);
  const anterior = periodos.anterior;
  try {
    const [consultasActual, consultasPrevio, paginasActual, paginasPrevio, cruceActual, lecturaInventario] = await Promise.all([
      acciones.leerCompleta(periodos.actual, ["query"]),
      acciones.leerCompleta(anterior, ["query"]),
      acciones.leerCompleta(periodos.actual, ["page"]),
      acciones.leerCompleta(anterior, ["page"]),
      conCruce ? acciones.leerCompleta(periodos.actual, ["query", "page"]) : Promise.resolve(null),
      conEnlaces ? inventarioAislado(deps, ids) : Promise.resolve({ inventario: null, error: false }),
    ]);
    const { inventario, error: rastreoError } = lecturaInventario;
    const dias = inventario?.fecha ? (ahora().getTime() - new Date(inventario.fecha).getTime()) / 86_400_000 : 0;
    return {
      estado: "ok",
      mensaje: null,
      ganancias: {
        periodo: periodos.actual,
        anterior,
        truncado: acciones.truncado,
        rastreoFecha: inventario?.fecha ?? null,
        rastreoIncompleto: inventario?.incompleto ?? false,
        rastreoAntiguo: dias > UMBRALES.enlacesInternos.rastreoDiasMax,
        rastreoError,
        vistas: calcularGanancias({
          consultas: { actual: consultasActual.filas, previo: consultasPrevio.filas, actualTruncado: consultasActual.truncado, previoTruncado: consultasPrevio.truncado },
          paginas: { actual: paginasActual.filas, previo: paginasPrevio.filas, actualTruncado: paginasActual.truncado, previoTruncado: paginasPrevio.truncado },
          cruce: cruceActual ? { actual: cruceActual.filas, truncado: cruceActual.truncado } : null,
          enlaces: inventario ? { entrantes: inventario.entrantes, incompleto: inventario.incompleto } : null,
          rastreo: conEnlaces ? (inventario ? { paginas: inventario.paginas, incompleto: inventario.incompleto } : null) : undefined,
        }),
      },
    };
  } catch (error) {
    if (esErrorDeLimite(error)) throw error;
    deps.logger.error({ evento: "seo.ganancias.lectura_fallida", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer las ganancias rápidas");
    return { estado: "error", mensaje: mensajeDeError(error), ganancias: null };
  }
}
