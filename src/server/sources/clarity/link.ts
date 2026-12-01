import type { Logger } from "pino";
import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { ConnectionNotFoundError, SiteNotFoundError } from "../../db/errors";
import type { Database, WorkspaceData } from "../../db";
import type { ConnectionSummary } from "../../db/repositories/connections";
import { getLogger } from "../../logger";
import { CLARITY_DAY_BASIS, CLARITY_URL, insightsSchema } from "./queries";

export type ClarityErrorCode = "token_invalido" | "limite" | "respuesta_no_valida" | "no_disponible";

/** No se pudo verificar el token de Clarity; el mensaje dice qué corregir y nunca lleva el token ni la respuesta. */
export class ClarityError extends Error {
  constructor(readonly code: ClarityErrorCode, mensaje: string) {
    super(mensaje);
    this.name = "ClarityError";
  }
}

export interface ClarityLinkDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
}

/**
 * Enlaza el proyecto de Clarity de una web: verifica el token con una petición (cuenta para el límite diario),
 * lo guarda cifrado en la conexión y deja que la primera foto llegue con la lectura diaria: la API no tiene
 * historial, así que no se pide relleno.
 */
export async function linkClarityProject(
  deps: ClarityLinkDeps,
  input: { workspaceId: string; siteId: string; projectId: string; token: string },
): Promise<{ connection: ConnectionSummary }> {
  const data = deps.getData(input.workspaceId);
  if (!(await data.sites.get(input.siteId))) throw new SiteNotFoundError();
  const requester = createGuardedRequester({ db: deps.db, module: "analiticas", transport: withReadAllowlist(deps.transport), getAuthorization: () => `Bearer ${input.token}` });
  const r = await requester({ workspaceId: input.workspaceId, siteId: input.siteId }, { url: `${CLARITY_URL}?numOfDays=1`, method: "GET" });
  if (r.status === 401 || r.status === 403) throw new ClarityError("token_invalido", "Clarity no acepta este token. Genera otro en Ajustes > Exportación de datos del proyecto y pégalo entero.");
  if (r.status === 429) throw new ClarityError("limite", "Clarity ha agotado el límite diario de peticiones de este proyecto. Inténtalo de nuevo mañana.");
  if (r.status < 200 || r.status >= 300) throw new ClarityError("no_disponible", "Clarity no ha respondido bien. Inténtalo de nuevo en unos minutos.");
  let json: unknown;
  try {
    json = JSON.parse(r.body);
  } catch {
    json = undefined;
  }
  if (!insightsSchema.safeParse(json).success) throw new ClarityError("respuesta_no_valida", "Clarity devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");

  const connection = await data.connections.linkWithCredentials({
    siteId: input.siteId,
    source: "clarity",
    credentials: input.token,
    resourceId: input.projectId,
    resourceLabel: `Proyecto ${input.projectId}`,
    resourceMeta: { projectId: input.projectId, enlace: `https://clarity.microsoft.com/projects/view/${input.projectId}/dashboard` },
    dayBasis: CLARITY_DAY_BASIS,
  });
  (deps.logger ?? getLogger()).info({ evento: "clarity.proyecto.enlazado", workspaceId: input.workspaceId, siteId: input.siteId, connectionId: connection.id }, "Proyecto de Clarity enlazado");
  return { connection };
}

/** Desvincula Clarity de una web: la conexión pasa a `revoked`, se descarta el token y se conservan las métricas. */
export async function unlinkClarityProject(deps: ClarityLinkDeps, input: { workspaceId: string; connectionId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const conexion = await data.connections.get(input.connectionId);
  if (!conexion || conexion.source !== "clarity") throw new ConnectionNotFoundError();
  await data.connections.setStatus(conexion.id, "revoked");
  await data.connections.clearCredentials(conexion.id);
  (deps.logger ?? getLogger()).info({ evento: "clarity.proyecto.desvinculado", workspaceId: input.workspaceId, siteId: conexion.siteId, connectionId: conexion.id }, "Clarity desvinculado");
}
