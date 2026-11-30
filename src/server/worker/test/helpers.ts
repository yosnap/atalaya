import { crearLogger } from "../../logger";
import type { ConnectorRequest, ConnectorTransport } from "../../connectors/connector";
import { createWorkspace, webDb, workerDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import type { JobContext } from "../jobs";

/** Contexto de trabajo con el rol real del trabajador, un logger que guarda sus líneas y un transporte que cuenta salidas. */
export function buildJobContext() {
  const lineas: string[] = [];
  const salidas: ConnectorRequest[] = [];
  const transport: ConnectorTransport = async (peticion) => {
    salidas.push(peticion);
    return { status: 200, headers: {}, body: "<title>Portada</title>" };
  };
  const logger = crearLogger({ level: "info", destino: { write: (linea: string) => void lineas.push(linea) } });
  const db = workerDb();
  const contexto: JobContext = { db, getData: (espacio) => forWorkspace(db, espacio), transport, logger };
  return { contexto, lineas, salidas };
}

/** Espacio con una web registrada (la escritura va con el rol de la web: el trabajador solo lee). */
export async function seedSpaceWithSite() {
  const espacio = await createWorkspace();
  const web = await espacio.sites.create({ name: "Web", domain: `trabajo-${Date.now().toString(36)}.ejemplo.com` });
  return { workspaceId: espacio.workspaceId, data: espacio, site: web, webDb: webDb() };
}

export async function waitFor(condicion: () => boolean, ms = 20_000): Promise<void> {
  const limite = Date.now() + ms;
  while (!condicion()) {
    if (Date.now() > limite) throw new Error("Tiempo de espera agotado.");
    await new Promise((r) => setTimeout(r, 100));
  }
}
