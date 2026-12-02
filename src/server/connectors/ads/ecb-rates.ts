import type { FxRateInput } from "../../db/repositories/fx-rates";
import type { ConnectorScope } from "../connector";
import type { AdsRequesterDeps } from "./ads-requester";
import { createGuardedRequester } from "../connector";
import { withReadAllowlist } from "../read-endpoints";
import { RequestRejectedError, errorFromStatus } from "../source-reader";
import { ECB_HOST } from "./constants";

/** Extrae los tipos diarios del XML del BCE. Ignora cualquier valor que no cumpla el formato; no ejecuta nada del XML. */
export function parseEcbRates(xml: string): FxRateInput[] {
  const salida: FxRateInput[] = [];
  const dias = xml.matchAll(/<Cube\s+time="(\d{4}-\d{2}-\d{2})"\s*>([\s\S]*?)<\/Cube>/g);
  for (const dia of dias) {
    const fecha = dia[1]!;
    for (const tipo of dia[2]!.matchAll(/<Cube\s+currency="([A-Z]{3})"\s+rate="([0-9]+(?:\.[0-9]+)?)"\s*\/>/g)) {
      const valor = tipo[2]!;
      if (valor.length > 19 || Number(valor) <= 0) continue;
      salida.push({ rateDate: fecha, currencyCode: tipo[1]!, eurRate: valor });
    }
  }
  return salida;
}

/** Descarga los tipos de los últimos 90 días del BCE tras el cerrojo del módulo `campanas`. Sin credenciales. */
export function createEcbRatesFetcher(deps: AdsRequesterDeps) {
  if (!deps.isActive && !deps.db) throw new Error("Hace falta el cerrojo del módulo o la base de datos.");
  const pedir = createGuardedRequester({
    transport: withReadAllowlist(deps.transport),
    module: "campanas",
    ...(deps.isActive ? { isActive: deps.isActive } : { db: deps.db! }),
  } as Parameters<typeof createGuardedRequester>[0]);
  return async function fetchEcbRates(scope: ConnectorScope): Promise<FxRateInput[]> {
    const respuesta = await pedir(scope, { url: `https://${ECB_HOST}/stats/eurofxref/eurofxref-hist-90d.xml` });
    const fallo = errorFromStatus(respuesta.status);
    if (fallo) throw fallo;
    const tipos = parseEcbRates(respuesta.body);
    if (tipos.length === 0) throw new RequestRejectedError("El BCE no devolvió tipos de cambio reconocibles.", respuesta.status);
    return tipos;
  };
}
