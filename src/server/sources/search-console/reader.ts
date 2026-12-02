import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { NotFoundError, QuotaExceededError, TransientError, type SourceReader, type SourceScope } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import type { GoogleTokenManager } from "../../oauth/google-tokens";
import { isReaderActive } from "../../sync/reader-gate";
import { errorFromGoogleResponse } from "../google/errors";
import { DEFAULT_TOP_N, GSC_DELAY_DAYS, GSC_DIMENSIONS, GSC_TIME_ZONE, OTHERS_LABEL, dimensionQuery, queryResponseSchema, totalsQuery, type GscQuery, type GscResponse } from "./queries";

export interface SearchConsoleReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  tokens: Pick<GoogleTokenManager, "getAuthorization">;
  topN?: number;
  /** Esperas (ms) ante `QuotaExceeded` antes de rendirse; el trabajo se reintenta después. */
  quotaBackoffMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const BACKOFF_POR_DEFECTO = [2000, 5000, 15000] as const;
const DIA_MS = 86_400_000;

/** Día `AAAA-MM-DD` de un instante en una zona horaria. */
function diaEnZona(instante: Date, zona: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

/** Resta días a un `AAAA-MM-DD` sin depender de la zona local. */
function restarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) - n * DIA_MS).toISOString().slice(0, 10);
}

/**
 * Lector diario de Search Console. El día es el de hora del Pacífico (`gsc:PT`). Un día reciente sin
 * filas (dentro del retraso habitual de la fuente) lanza un error en lugar de devolver un vacío: el
 * motor reemplaza el día entero y un vacío falso borraría datos buenos.
 */
export function createSearchConsoleReader(deps: SearchConsoleReaderDeps): SourceReader<never> {
  const topN = deps.topN ?? DEFAULT_TOP_N;
  const esperas = deps.quotaBackoffMs ?? BACKOFF_POR_DEFECTO;
  const dormir = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ahora = deps.now ?? (() => new Date());

  async function consultar(scope: SourceScope<never>, accountId: string, sitio: string, consulta: GscQuery): Promise<GscResponse> {
    const requester = createGuardedRequester({
      // Fuente compartida: sale si Analíticas o SEO están activos en la web.
      isActive: (s) => isReaderActive(deps.db, s, { module: "analiticas", sharedWith: ["seo"] }),
      module: "analiticas",
      transport: withReadAllowlist(deps.transport),
      getAuthorization: (s) => deps.tokens.getAuthorization(s.workspaceId, accountId),
    });
    const url = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(sitio)}/searchAnalytics/query`;
    for (let intento = 0; ; intento++) {
      const respuesta = await requester(
        { workspaceId: scope.workspaceId, siteId: scope.siteId },
        { url, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(consulta) },
      );
      const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
      if (fallo instanceof QuotaExceededError && intento < esperas.length) {
        await dormir(esperas[intento]!);
        continue;
      }
      if (fallo) throw fallo;
      let json: unknown;
      try {
        json = JSON.parse(respuesta.body);
      } catch {
        json = undefined;
      }
      const valido = queryResponseSchema.safeParse(json);
      if (!valido.success) throw new TransientError("Search Console devolvió una respuesta que no se puede leer.", respuesta.status);
      return valido.data;
    }
  }

  return {
    source: "search_console",
    module: "analiticas",
    sharedWith: ["seo"],
    async readDay(scope, day) {
      const data = deps.getData(scope.workspaceId);
      const conexion = await data.connections.get(scope.connectionId);
      if (!conexion || !conexion.providerAccountId || !conexion.resourceId || conexion.resourceId.length > 300) {
        throw new NotFoundError("La conexión de Search Console no tiene un sitio válido.");
      }
      const cuenta = conexion.providerAccountId;
      const sitio = conexion.resourceId;

      const totales = await consultar(scope, cuenta, sitio, totalsQuery(day));
      const hoy = diaEnZona(ahora(), GSC_TIME_ZONE);
      const sinFilas = totales.rows.length === 0;
      if (day >= hoy || (sinFilas && day > restarDias(hoy, GSC_DELAY_DAYS))) throw new TransientError(`Search Console aún no ha procesado el día ${day}.`);

      const fila = (metric: string, dimensionKey: string, dimensionValue: string, value: number): MetricRowInput => ({
        siteId: scope.siteId, module: "analiticas", source: "search_console", metric, dimensionKey, dimensionValue: dimensionValue.slice(0, 512), date: day, value,
      });
      const conMetricas = (key: string, valor: string, clics: number, impresiones: number, posicion: number): MetricRowInput[] => [
        fila("clics", key, valor, clics),
        fila("impresiones", key, valor, impresiones),
        fila("ctr", key, valor, impresiones > 0 ? clics / impresiones : 0),
        fila("posicion", key, valor, posicion),
      ];

      const t = totales.rows[0];
      const totClics = t?.clicks ?? 0;
      const totImpr = t?.impressions ?? 0;
      const totPos = t?.position ?? 0;
      const salida = conMetricas("", "", totClics, totImpr, totPos);
      if (sinFilas) return salida; // día antiguo sin tráfico: ceros explícitos, no un hueco

      for (const dim of GSC_DIMENSIONS) {
        const r = await consultar(scope, cuenta, sitio, dimensionQuery(day, dim.api, topN));
        let clics = 0;
        let impr = 0;
        let posPonderada = 0;
        for (const f of r.rows) {
          const valor = f.keys[0] || "(not set)";
          const pos = f.position ?? 0;
          clics += f.clicks;
          impr += f.impressions;
          posPonderada += pos * f.impressions;
          salida.push(...conMetricas(dim.key, valor, f.clicks, f.impressions, pos));
        }
        // Lo que no cabe entre las N mayores (y las consultas anonimizadas) se agrupa; su posición se pondera por impresiones.
        const restoImpr = totImpr - impr;
        if (r.rows.length >= topN && restoImpr > 1e-9) {
          const restoPos = Math.max(1, (totPos * totImpr - posPonderada) / restoImpr);
          salida.push(...conMetricas(dim.key, OTHERS_LABEL, Math.max(0, totClics - clics), restoImpr, restoPos));
        }
      }
      return salida;
    },
  };
}
