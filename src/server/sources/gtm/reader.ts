import { createGuardedRequester, ModuleDisabledError, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { NotFoundError, TransientError } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { GoogleTokenManager } from "../../oauth/google-tokens";
import { errorFromGoogleResponse } from "../google/errors";
import { auditSnapshot, type DetectedFinding, type GtmSnapshot } from "./audit-rules";
import { CONTAINER_PATH, gtmUrls, latestHeaderSchema, liveVersionSchema, workspaceStatusSchema, workspacesSchema } from "./queries";
import type { z } from "zod";

export interface GtmAuditorDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  tokens: Pick<GoogleTokenManager, "getAuthorization">;
}

export interface GtmAuditScope {
  workspaceId: string;
  siteId: string;
  connectionId: string;
}

/** Máximo de espacios de trabajo que se leen por contenedor, para acotar las peticiones. */
const MAX_WORKSPACES = 20;

/**
 * Auditoría de solo lectura de un contenedor de GTM: lee versión en vivo, última versión y cambios
 * pendientes de cada espacio de trabajo, aplica las reglas y deja los hallazgos al día. No modifica nada
 * en GTM. Con el módulo apagado no hace ninguna petición y devuelve `undefined`.
 */
export function createGtmAuditor(deps: GtmAuditorDeps) {
  async function leer<T extends z.ZodTypeAny>(scope: GtmAuditScope, cuenta: string, url: string, esquema: T): Promise<z.infer<T>> {
    const requester = createGuardedRequester({
      db: deps.db,
      module: "analiticas",
      transport: withReadAllowlist(deps.transport),
      getAuthorization: (s) => deps.tokens.getAuthorization(s.workspaceId, cuenta),
    });
    const respuesta = await requester({ workspaceId: scope.workspaceId, siteId: scope.siteId }, { url, method: "GET" });
    const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
    if (fallo) throw fallo;
    let json: unknown;
    try {
      json = JSON.parse(respuesta.body);
    } catch {
      json = undefined;
    }
    const valido = esquema.safeParse(json);
    if (!valido.success) throw new TransientError("Tag Manager devolvió una respuesta que no se puede leer.", respuesta.status);
    return valido.data;
  }

  async function snapshot(scope: GtmAuditScope, cuenta: string, contenedor: string): Promise<GtmSnapshot> {
    const live = await leer(scope, cuenta, gtmUrls.liveVersion(contenedor), liveVersionSchema);
    const ultima = await leer(scope, cuenta, gtmUrls.latestHeader(contenedor), latestHeaderSchema);
    const espacios: { workspaceId: string; name: string }[] = [];
    let pagina: string | undefined;
    do {
      const lote = await leer(scope, cuenta, gtmUrls.workspaces(contenedor, pagina), workspacesSchema);
      espacios.push(...lote.workspace);
      pagina = lote.nextPageToken;
    } while (pagina && espacios.length < MAX_WORKSPACES);
    const workspaces = [];
    for (const e of espacios.slice(0, MAX_WORKSPACES)) {
      const estado = await leer(scope, cuenta, gtmUrls.workspaceStatus(contenedor, e.workspaceId), workspaceStatusSchema);
      workspaces.push({ workspaceId: e.workspaceId, name: e.name, changes: estado.workspaceChange.length });
    }
    return { live, latestVersionId: ultima.containerVersionId, workspaces };
  }

  return {
    async audit(scope: GtmAuditScope): Promise<{ findings: DetectedFinding[]; written: number; resolved: number } | undefined> {
      const data = deps.getData(scope.workspaceId);
      const conexion = await data.connections.get(scope.connectionId);
      if (!conexion || !conexion.providerAccountId || !conexion.resourceId || !CONTAINER_PATH.test(conexion.resourceId)) {
        throw new NotFoundError("La conexión de Tag Manager no tiene un contenedor válido.");
      }
      let instantanea: GtmSnapshot;
      try {
        instantanea = await snapshot(scope, conexion.providerAccountId, conexion.resourceId);
      } catch (e) {
        if (e instanceof ModuleDisabledError) return undefined;
        throw e;
      }
      const findings = auditSnapshot(instantanea);
      const resultado = await data.gtmFindings.reconcile(scope.siteId, findings);
      return resultado && { findings, ...resultado };
    },
  };
}
