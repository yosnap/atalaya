import { Writable } from "node:stream";
import { createRecordingTransport, type RecordedFixture } from "../../connectors/recording-transport";
import type { ConnectorRequest } from "../../connectors/connector";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, createWorkspace, testKeyring, webDb, workerDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import type { JobContext } from "../../worker/jobs";
import { saveDataforseoAccount } from "./account";

closeDatabasesAfterAll();

export const USER_DATA = "GET api.dataforseo.com/v3/appendix/user_data";
const saldoOk = { body: JSON.stringify({ status_code: 20000, cost: 0, tasks: [{ status_code: 20000, cost: 0, result: [{ money: { balance: 50 } }] }] }) };

type Fixture = RecordedFixture | ((peticion: ConnectorRequest) => RecordedFixture);

/**
 * Espacio de prueba con una web, el módulo SEO encendido (salvo `modulo: false`), cuenta de DataForSEO verificada
 * y un transporte que cuenta las salidas. El presupuesto mensual se fija con `presupuesto`.
 */
export async function montarSeo(opciones: { domain?: string; fixtures?: Record<string, Fixture>; modulo?: boolean; presupuesto?: number } = {}) {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Tienda", domain: opciones.domain ?? "tienda.es" });
  if (opciones.modulo !== false) {
    await data.modules.setForWorkspace("seo", true);
    await data.modules.setForSite(site.id, "seo", true);
  }
  if (opciones.presupuesto !== undefined) await data.settings.setSeoMonthlyBudgetUsd(opciones.presupuesto);
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", secretos: [], destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const alta = createRecordingTransport({ [USER_DATA]: saldoOk });
  const deps = { db: workerDb(), getData: (w: string) => forWorkspace(workerDb(), w, testKeyring), transport: alta.transport, logger };
  const depsWeb = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport: alta.transport, logger };
  await saveDataforseoAccount(depsWeb, { workspaceId: data.workspaceId, login: "paulo@ejemplo.com", password: ["clave", "de", "prueba"].join("-") });
  const rec = createRecordingTransport(opciones.fixtures ?? {});
  const contexto: JobContext = { db: workerDb(), getData: deps.getData, transport: rec.transport, logger };
  return { data, site, workspaceId: data.workspaceId, rec, contexto, lineas, logger };
}
