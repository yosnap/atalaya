import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { NotFoundError, TransientError } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { GoogleTokenManager } from "../../oauth/google-tokens";
import type { Logger } from "pino";
import { errorFromGoogleResponse } from "../google/errors";

/** Dependencias de las lecturas de Search Console que son propias del módulo SEO (sitemaps e inspección). */
export interface GscSeoDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  tokens: Pick<GoogleTokenManager, "getAuthorization">;
  logger: Logger;
  now?: () => Date;
}

export interface GscProperty {
  accountId: string;
  site: string;
}

/** Propiedad de Search Console conectada a la web; sin conexión válida lanza `NotFoundError`. */
export async function findGscProperty(deps: GscSeoDeps, ids: { workspaceId: string; siteId: string }): Promise<GscProperty> {
  const conexion = (await deps.getData(ids.workspaceId).connections.list(ids.siteId)).find((c) => c.source === "search_console" && c.status === "active");
  if (!conexion?.providerAccountId || !conexion.resourceId || conexion.resourceId.length > 300) {
    throw new NotFoundError("La web no tiene una conexión de Search Console válida.");
  }
  return { accountId: conexion.providerAccountId, site: conexion.resourceId };
}

/**
 * Llamada de SEO a Search Console. El cerrojo es solo el módulo `seo`: estas lecturas son suyas y no
 * dependen de Analíticas. Devuelve el JSON ya traducido a error tipado si Google rechaza.
 */
export async function callGscForSeo(deps: GscSeoDeps, ids: { workspaceId: string; siteId: string }, accountId: string, peticion: { url: string; method: "GET" | "POST"; body?: unknown }): Promise<unknown> {
  const requester = createGuardedRequester({
    db: deps.db,
    module: "seo",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: (s) => deps.tokens.getAuthorization(s.workspaceId, accountId),
  });
  const respuesta = await requester(
    { workspaceId: ids.workspaceId, siteId: ids.siteId },
    { url: peticion.url, method: peticion.method, headers: peticion.body ? { "content-type": "application/json" } : undefined, body: peticion.body ? JSON.stringify(peticion.body) : undefined },
  );
  const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
  if (fallo) throw fallo;
  try {
    return JSON.parse(respuesta.body);
  } catch {
    throw new TransientError("Search Console devolvió una respuesta que no se puede leer.", respuesta.status);
  }
}
