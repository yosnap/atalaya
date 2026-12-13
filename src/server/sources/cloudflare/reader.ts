import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError, errorFromStatus, type SourceReader } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { clasificarAgente, DIMENSION_BOT, METRICA_BOT, METRICA_BOTS_LEIDOS, METRICA_BOTS_TRUNCADO } from "../../../shared/bots-ia";
import { getLogger } from "../../logger";
import { botsGraphqlSchema, botsQuery, CF_BOT_LIMITE, CF_DAY_BASIS, CF_DERIVED_METRICS, CF_SUM_METRICS, dailyQuery, graphqlSchema, type CloudflareBotsGraphql, type CloudflareGraphql, type CloudflareGraphqlBody } from "./queries";

export interface CloudflareReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  quotaBackoffMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const BACKOFF_POR_DEFECTO = [2000, 5000, 15000] as const;
const ID_ZONA = /^[a-f0-9]{32}$/;
const DIA_MS = 86_400_000;

/** Traduce los errores de GraphQL (llegan con 200) sin copiar su texto. */
function errorDeGraphql(errores: NonNullable<CloudflareGraphql["errors"]>): Error {
  const texto = errores.map((e) => `${e.extensions?.code ?? ""} ${e.message}`).join(" ").toLowerCase();
  if (/authz|not authori[sz]ed|permission|access denied/.test(texto)) return new AuthExpiredError("El token de Cloudflare no tiene permiso para leer esta zona.");
  if (/rate limit|budget|quota/.test(texto)) return new QuotaExceededError("Límite de peticiones de Cloudflare agotado.");
  return new TransientError("Cloudflare devolvió un error al leer las analíticas.");
}

/**
 * Lector diario de Cloudflare (analíticas HTTP de la zona, día UTC, base `cf:UTC`). El token vive cifrado en la
 * conexión. Un día en curso, o el de ayer sin filas, lanza error en lugar de devolver un vacío que borraría datos buenos.
 */
export function createCloudflareReader(deps: CloudflareReaderDeps): SourceReader<never> {
  const esperas = deps.quotaBackoffMs ?? BACKOFF_POR_DEFECTO;
  const dormir = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ahora = deps.now ?? (() => new Date());

  return {
    source: "cloudflare",
    module: "analiticas",
    async readDay(scope, day) {
      const data = deps.getData(scope.workspaceId);
      const conexion = await data.connections.get(scope.connectionId);
      if (!conexion || !conexion.resourceId || !ID_ZONA.test(conexion.resourceId)) throw new NotFoundError("La conexión de Cloudflare no tiene una zona válida.");
      const zona = conexion.resourceId;
      if (conexion.dayBasis && conexion.dayBasis !== CF_DAY_BASIS) throw new NotFoundError("La conexión de Cloudflare tiene una base de día que no es UTC.");

      const requester = createGuardedRequester({
        db: deps.db,
        module: "analiticas",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: async () => {
          const token = await data.connections.readCredentials(scope.connectionId);
          if (!token) throw new AuthExpiredError("La conexión de Cloudflare no tiene token.");
          return `Bearer ${token}`;
        },
      });

      /** Una consulta GraphQL con reintento ante límite de peticiones; los errores de GraphQL llegan con 200. */
      async function consultar<T extends { errors?: CloudflareGraphql["errors"] }>(cuerpo: CloudflareGraphqlBody, esquema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }): Promise<T> {
        for (let intento = 0; ; intento++) {
          const r = await requester(
            { workspaceId: scope.workspaceId, siteId: scope.siteId },
            { url: "https://api.cloudflare.com/client/v4/graphql", method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) },
          );
          const fallo = errorFromStatus(r.status);
          if (fallo) throw fallo;
          let json: unknown;
          try {
            json = JSON.parse(r.body);
          } catch {
            json = undefined;
          }
          const valido = esquema.safeParse(json);
          if (!valido.success) throw new TransientError("Cloudflare devolvió una respuesta que no se puede leer.", r.status);
          if (valido.data.errors?.length) {
            const error = errorDeGraphql(valido.data.errors);
            if (error instanceof QuotaExceededError && intento < esperas.length) {
              await dormir(esperas[intento]!);
              continue;
            }
            throw error;
          }
          return valido.data;
        }
      }

      const respuesta = await consultar<CloudflareGraphql>(dailyQuery(zona, day), graphqlSchema);

      const zonas = respuesta.data?.viewer.zones ?? [];
      if (zonas.length === 0) throw new NotFoundError("Cloudflare no devuelve esta zona: el token ya no tiene acceso o la zona se eliminó.");
      const grupo = zonas[0]!.httpRequests1dGroups.find((g) => g.dimensions.date === day);

      const hoy = ahora().toISOString().slice(0, 10);
      const ayer = new Date(ahora().getTime() - DIA_MS).toISOString().slice(0, 10);
      if (day >= hoy || (!grupo && day >= ayer)) throw new TransientError(`Cloudflare aún no ha procesado el día ${day}.`);

      const fila = (metric: string, value: number): MetricRowInput => ({
        siteId: scope.siteId, module: "analiticas", source: "cloudflare", metric, dimensionKey: "", dimensionValue: "", date: day, value,
      });
      const estados = grupo?.sum.responseStatusMap ?? [];
      const clase = (desde: number) => estados.filter((e) => e.edgeResponseStatus >= desde && e.edgeResponseStatus < desde + 100).reduce((s, e) => s + e.requests, 0);
      const derivadas: Record<(typeof CF_DERIVED_METRICS)[number], number> = {
        visitantes_unicos: grupo?.uniq.uniques ?? 0,
        peticiones_4xx: clase(400),
        peticiones_5xx: clase(500),
      };
      const bots = await leerBots(consultar, zona, day);
      return [
        ...(bots.leido ? [fila(METRICA_BOTS_LEIDOS, 1)] : []),
        ...(bots.truncado ? [fila(METRICA_BOTS_TRUNCADO, 1)] : []),
        ...bots.familias.map((b) => ({ ...fila(METRICA_BOT, b.valor), dimensionKey: DIMENSION_BOT, dimensionValue: b.familia })),
        ...CF_SUM_METRICS.map((m) => fila(m.metric, grupo?.sum[m.api] ?? 0)),
        ...CF_DERIVED_METRICS.map((m) => fila(m, derivadas[m])),
      ];
    },
  };
}

/**
 * Peticiones de bots del día por familia. Es un dato opcional: cualquier fallo del conjunto de datos adaptativo
 * (permiso o plan sin acceso, retención, límite, red, respuesta ilegible) se registra y deja el día sin dato de bots,
 * sin bloquear las peticiones y el ancho de banda. Si el resultado llega al límite de filas se marca como truncado.
 */
async function leerBots(
  consultar: (cuerpo: CloudflareGraphqlBody, esquema: typeof botsGraphqlSchema) => Promise<CloudflareBotsGraphql>,
  zona: string,
  day: string,
): Promise<{ leido: boolean; truncado: boolean; familias: { familia: string; valor: number }[] }> {
  let respuesta: CloudflareBotsGraphql;
  try {
    respuesta = await consultar(botsQuery(zona, day), botsGraphqlSchema);
  } catch (error) {
    // Solo el tipo y el mensaje propio del lector: nunca la petición ni sus cabeceras (llevan el token).
    getLogger().warn({ evento: "cloudflare.bots.sin_dato", dia: day, tipo: error instanceof Error ? error.name : "desconocido", motivo: error instanceof Error ? error.message : "" }, "Cloudflare no dio las peticiones de bots del día");
    return { leido: false, truncado: false, familias: [] };
  }
  const grupos = respuesta.data?.viewer.zones[0]?.httpRequestsAdaptiveGroups ?? [];
  const porFamilia = new Map<string, number>();
  for (const g of grupos) {
    const familia = clasificarAgente(g.dimensions.userAgent);
    if (familia) porFamilia.set(familia.clave, (porFamilia.get(familia.clave) ?? 0) + g.count);
  }
  return { leido: true, truncado: grupos.length >= CF_BOT_LIMITE, familias: [...porFamilia.entries()].map(([familia, valor]) => ({ familia, valor })) };
}
