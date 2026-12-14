import { getLogger } from "../logger";
import { getGoogleDeps, getGoogleTokens } from "../oauth/runtime";
import { calcularPeriodos } from "../sources/search-console/periodos";
import { claveUrl } from "./ganancias/cruces";
import { lector, propiedadDe, type InformeDeps } from "./gsc-informe";

type Ids = { workspaceId: string; siteId: string };

/**
 * Impresiones de Search Console por página en los últimos 28 días, con la clave de URL de `claveUrl` (sin esquema ni
 * `www.`). Usa la lectura con dimensión `page` de la caché de 12 horas y solo sale a Google si no está vigente. Si la web
 * no tiene Search Console o la lectura falla devuelve un mapa vacío: quien ordena cae entonces al orden estable.
 */
export async function impresionesPorPagina(deps: InformeDeps, ids: Ids, ahora: () => Date = () => new Date()): Promise<Map<string, number>> {
  const mapa = new Map<string, number>();
  try {
    const propiedad = await propiedadDe(deps, ids);
    if (!propiedad) return mapa;
    const filas = await lector(deps, ids, propiedad, ahora).leer(calcularPeriodos("28d", ahora()).actual, ["page"]);
    for (const f of filas) {
      const clave = f.keys[0] ? claveUrl(f.keys[0]) : null;
      if (clave !== null) mapa.set(clave, (mapa.get(clave) ?? 0) + f.impressions);
    }
  } catch (error) {
    deps.logger.warn({ evento: "seo.plan.impresiones_no_disponibles", workspaceId: ids.workspaceId, siteId: ids.siteId, err: error instanceof Error ? error : { tipo: typeof error } }, "No se pudieron leer las impresiones de Search Console para ordenar el plan");
  }
  return mapa;
}

/** Ordena URLs por impresiones (de más a menos); las que no tienen dato van al final y el orden de partida se conserva. */
export function ordenarPorImpresiones(urls: readonly string[], impresiones: ReadonlyMap<string, number>): string[] {
  if (impresiones.size === 0) return [...urls];
  const valor = (url: string): number => {
    const clave = claveUrl(url);
    return clave === null ? -1 : (impresiones.get(clave) ?? -1);
  };
  return urls.map((url, i) => ({ url, i, v: valor(url) })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.url);
}

/** Impresiones para ordenar el plan con las dependencias de la aplicación; sin cliente OAuth de lectura devuelve un mapa vacío. */
export async function impresionesDelPlan(ids: Ids): Promise<Map<string, number>> {
  const tokens = getGoogleTokens();
  if (!tokens) return new Map();
  const { oauth } = getGoogleDeps();
  return impresionesPorPagina({ db: oauth.db, getData: oauth.getData, transport: oauth.transport, tokens, logger: getLogger() }, ids);
}
