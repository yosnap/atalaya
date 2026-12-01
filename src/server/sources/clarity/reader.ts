import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { AuthExpiredError, DailyBudgetExhaustedError, NotFoundError, TransientError, errorFromStatus, type SourceReader } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import {
  CLARITY_ATTEMPT_BUDGET, CLARITY_DAY_BASIS, CLARITY_METRICS, CLARITY_QUERY, CLARITY_TOP_ROWS, CLARITY_URL, insightsSchema, readField, readNumber,
} from "./queries";

export interface ClarityReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  now?: () => Date;
}

const DIA_MS = 86_400_000;
const ID_PROYECTO = /^[A-Za-z0-9]{4,32}$/;

/**
 * Lector de la foto diaria de Clarity. La API solo da las últimas 24 h desde la llamada, sin fecha: la foto se
 * asigna al día UTC anterior al de la lectura y cualquier otro día se rechaza, porque no hay historial que leer.
 * El consumo de la cuota diaria (10 peticiones por proyecto) se cuenta con los intentos de `sync_job` de todas
 * las webs del proyecto; al pasar el presupuesto no se sale a la red ni se reintenta.
 */
export function createClarityReader(deps: ClarityReaderDeps): SourceReader<never> {
  const ahora = deps.now ?? (() => new Date());

  return {
    source: "clarity",
    module: "analiticas",
    async readDay(scope, day) {
      const data = deps.getData(scope.workspaceId);
      const conexion = await data.connections.get(scope.connectionId);
      if (!conexion || !conexion.resourceId || !ID_PROYECTO.test(conexion.resourceId)) throw new NotFoundError("La conexión de Clarity no tiene un proyecto válido.");
      if (conexion.dayBasis && conexion.dayBasis !== CLARITY_DAY_BASIS) throw new NotFoundError("La conexión de Clarity tiene una base de día que no es UTC.");

      const instante = ahora();
      const ayer = new Date(instante.getTime() - DIA_MS).toISOString().slice(0, 10);
      if (day !== ayer) throw new NotFoundError(`Clarity solo permite leer las últimas 24 horas: no hay historial para el día ${day}.`);

      const inicioDelDia = new Date(`${instante.toISOString().slice(0, 10)}T00:00:00Z`);
      if ((await data.syncJobs.clarityAttemptsSince(conexion.resourceId, inicioDelDia)) > CLARITY_ATTEMPT_BUDGET) {
        throw new DailyBudgetExhaustedError("Se agotó el presupuesto diario de lecturas de Clarity para este proyecto; se reintentará mañana.");
      }

      const requester = createGuardedRequester({
        db: deps.db,
        module: "analiticas",
        transport: withReadAllowlist(deps.transport),
        getAuthorization: async () => {
          const token = await data.connections.readCredentials(scope.connectionId);
          if (!token) throw new AuthExpiredError("La conexión de Clarity no tiene token.");
          return `Bearer ${token}`;
        },
      });
      const r = await requester({ workspaceId: scope.workspaceId, siteId: scope.siteId }, { url: `${CLARITY_URL}?${CLARITY_QUERY}`, method: "GET" });
      // Un 429 de Clarity es su límite diario: no se reintenta hoy.
      if (r.status === 429) throw new DailyBudgetExhaustedError("Clarity indica que se superó su límite diario de peticiones.");
      const fallo = errorFromStatus(r.status);
      if (fallo) throw fallo;
      let json: unknown;
      try {
        json = JSON.parse(r.body);
      } catch {
        json = undefined;
      }
      const valido = insightsSchema.safeParse(json);
      if (!valido.success) throw new TransientError("Clarity devolvió una respuesta que no se puede leer.", r.status);

      const fila = (metric: string, dimensionKey: string, dimensionValue: string, value: number): MetricRowInput => ({
        siteId: scope.siteId, module: "analiticas", source: "clarity", metric, dimensionKey, dimensionValue: dimensionValue.slice(0, 512), date: day, value,
      });
      const salida: MetricRowInput[] = [];
      for (const def of CLARITY_METRICS) {
        const bloque = valido.data.find((m) => m.metricName === def.api);
        if (!bloque) continue;
        const filas = bloque.information.flatMap((f) => {
          const valor = readNumber(f[def.field]);
          if (valor === undefined) return [];
          const url = String(readField(f, "url") ?? "(sin página)");
          const dispositivo = String(readField(f, "device") ?? "(sin dispositivo)");
          return [{ clave: `${dispositivo}|${url}`, valor }];
        });
        if (def.additive) salida.push(fila(def.metric, "", "", filas.reduce((s, f) => s + f.valor, 0)));
        const mayores = [...filas].sort((a, b) => b.valor - a.valor).slice(0, CLARITY_TOP_ROWS);
        for (const f of mayores) salida.push(fila(def.metric, "dispositivo_pagina", f.clave, f.valor));
      }
      // Sin ninguna métrica conocida la plataforma aún no ha procesado la ventana: un vacío borraría datos buenos.
      if (salida.length === 0) throw new TransientError(`Clarity aún no devuelve datos para el día ${day}.`, r.status);
      return salida;
    },
  };
}
