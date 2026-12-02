import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import {
  DayBasisChangedError,
  NotFoundError,
  QuotaExceededError,
  TransientError,
  type SourceReader,
  type SourceScope,
} from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import type { GoogleTokenManager } from "../../oauth/google-tokens";
import { errorFromGoogleResponse } from "../google/errors";
import { CAMPAIGN_TRAFFIC_DIMENSION, CAMPAIGN_TRAFFIC_METRICS, CAMPAIGN_TRAFFIC_SEPARATOR, DEFAULT_TOP_N, campaignTrafficQuery, GA4_DIMENSIONS, GA4_METRICS, ORGANIC_LANDING_DIMENSION, ORGANIC_LANDING_METRICS, OTHERS_LABEL, dimensionQuery, organicLandingQuery, reportSchema, totalsQuery, type Ga4Query, type Ga4Report } from "./queries";

export interface Ga4ReaderDeps {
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
const ID_PROPIEDAD = /^\d{1,20}$/;

/** Día `AAAA-MM-DD` de un instante en una zona horaria. */
function diaEnZona(instante: Date, zona: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

const numero = (texto: string | undefined): number => {
  const n = Number(texto);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Lector diario de GA4. El día que se pide es el día de la propiedad (su zona horaria, guardada como
 * `day_basis`). Un día que GA4 aún no ha procesado lanza un error en lugar de devolver filas vacías:
 * el motor reemplaza el día entero y un vacío falso borraría datos buenos.
 */
export function createGa4Reader(deps: Ga4ReaderDeps): SourceReader<never> {
  const topN = deps.topN ?? DEFAULT_TOP_N;
  const esperas = deps.quotaBackoffMs ?? BACKOFF_POR_DEFECTO;
  const dormir = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ahora = deps.now ?? (() => new Date());

  async function informe(scope: SourceScope<never>, accountId: string, propiedad: string, consulta: Ga4Query): Promise<Ga4Report> {
    const requester = createGuardedRequester({
      db: deps.db,
      module: "analiticas",
      transport: withReadAllowlist(deps.transport),
      getAuthorization: (s) => deps.tokens.getAuthorization(s.workspaceId, accountId),
    });
    const url = `https://analyticsdata.googleapis.com/v1beta/properties/${propiedad}:runReport`;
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
      const valido = reportSchema.safeParse(json);
      if (!valido.success) throw new TransientError("GA4 devolvió una respuesta que no se puede leer.", respuesta.status);
      return valido.data;
    }
  }

  return {
    source: "ga4",
    module: "analiticas",
    async readDay(scope, day) {
      const data = deps.getData(scope.workspaceId);
      const conexion = await data.connections.get(scope.connectionId);
      if (!conexion || !conexion.providerAccountId || !conexion.resourceId || !ID_PROPIEDAD.test(conexion.resourceId)) {
        throw new NotFoundError("La conexión de GA4 no tiene una propiedad válida.");
      }
      const cuenta = conexion.providerAccountId;
      const propiedad = conexion.resourceId;

      const totales = await informe(scope, cuenta, propiedad, totalsQuery(day));
      const zona = totales.metadata.timeZone;
      if (!zona) throw new TransientError("GA4 no indicó la zona horaria de la propiedad.");
      if (conexion.dayBasis && conexion.dayBasis !== `ga4:${zona}`) {
        throw new DayBasisChangedError("La zona horaria de la propiedad de GA4 ha cambiado: vuelve a enlazarla para no mezclar días de bases distintas.");
      }
      // El día en curso (y los futuros) de la propiedad no está completo; el de ayer sin filas aún puede estar sin procesar.
      const hoy = diaEnZona(ahora(), zona);
      const ayer = diaEnZona(new Date(ahora().getTime() - 86_400_000), zona);
      const sinFilas = totales.rows.length === 0;
      if (day >= hoy || (sinFilas && day >= ayer)) throw new TransientError(`GA4 aún no ha procesado el día ${day}.`);

      const fila = (metric: string, dimensionKey: string, dimensionValue: string, value: number): MetricRowInput => ({
        siteId: scope.siteId, module: "analiticas", source: "ga4", metric, dimensionKey, dimensionValue: dimensionValue.slice(0, 512), date: day, value,
      });
      const valoresTotales = GA4_METRICS.map((_, i) => numero(totales.rows[0]?.metricValues[i]?.value));
      const salida = GA4_METRICS.map((m, i) => fila(m.metric, "", "", valoresTotales[i]!));
      if (sinFilas) return salida; // día antiguo sin tráfico: ceros explícitos, no un hueco

      for (const dim of GA4_DIMENSIONS) {
        const r = await informe(scope, cuenta, propiedad, dimensionQuery(day, dim.api, topN));
        const sumas = GA4_METRICS.map(() => 0);
        for (const f of r.rows) {
          const valor = f.dimensionValues[0]?.value || "(not set)";
          GA4_METRICS.forEach((m, i) => {
            const v = numero(f.metricValues[i]?.value);
            sumas[i]! += v;
            salida.push(fila(m.metric, dim.key, valor, v));
          });
        }
        // Lo que no cabe entre las N mayores se agrupa; los usuarios no se suman entre filas, así que no se agrupan.
        GA4_METRICS.forEach((m, i) => {
          const resto = valoresTotales[i]! - sumas[i]!;
          if (m.additive && resto > 1e-9 && r.rows.length >= topN) salida.push(fila(m.metric, dim.key, OTHERS_LABEL, resto));
        });
      }
      // Páginas de entrada del tráfico orgánico con sus conversiones: alimentan el cruce de SEO con GA4.
      const organico = await informe(scope, cuenta, propiedad, organicLandingQuery(day, topN));
      for (const f of organico.rows) {
        const pagina = f.dimensionValues[0]?.value || "(not set)";
        ORGANIC_LANDING_METRICS.forEach((m, i) => salida.push(fila(m.metric, ORGANIC_LANDING_DIMENSION, pagina, numero(f.metricValues[i]?.value))));
      }
      // Tráfico por fuente, medio y campaña: base del cruce con las campañas de anuncios.
      const campanas = await informe(scope, cuenta, propiedad, campaignTrafficQuery(day, topN));
      for (const f of campanas.rows) {
        const clave = [0, 1, 2].map((i) => (f.dimensionValues[i]?.value || "(not set)").split(CAMPAIGN_TRAFFIC_SEPARATOR).join("/")).join(CAMPAIGN_TRAFFIC_SEPARATOR);
        CAMPAIGN_TRAFFIC_METRICS.forEach((m, i) => salida.push(fila(m.metric, CAMPAIGN_TRAFFIC_DIMENSION, clave, numero(f.metricValues[i]?.value))));
      }
      return salida;
    },
  };
}
