import type { Logger } from "pino";
import { createGuardedRequester, type ConnectorScope, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { ConnectionNotFoundError, SiteNotFoundError } from "../../db/errors";
import type { Database, WorkspaceData } from "../../db";
import type { ConnectionSummary } from "../../db/repositories/connections";
import { getLogger } from "../../logger";
import { BACKFILL_DAYS } from "../google/resources";
import { CF_DAY_BASIS, verifySchema, zonesSchema } from "./queries";

export type CloudflareErrorCode = "token_invalido" | "sin_permiso" | "zona_no_disponible" | "limite" | "respuesta_no_valida" | "no_disponible";

/** No se pudo verificar el token o listar o enlazar la zona; el mensaje dice qué corregir y nunca lleva el token ni la respuesta. */
export class CloudflareError extends Error {
  constructor(readonly code: CloudflareErrorCode, mensaje: string) {
    super(mensaje);
    this.name = "CloudflareError";
  }
}

export interface CloudflareZoneDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
  now?: () => Date;
}

export interface CloudflareZone {
  zoneId: string;
  name: string;
  status: string;
  accountName: string;
}

const MAX_PAGINAS = 10;
const ID_ZONA = /^[a-f0-9]{32}$/;

/** Traduce lo que falló en una llamada con el token pegado a un aviso concreto, sin copiar nada de la respuesta. */
function aviso(error: unknown, paso: "verificar" | "zonas"): CloudflareError {
  if (error instanceof CloudflareError) return error;
  if (error instanceof AuthExpiredError) {
    return paso === "verificar"
      ? new CloudflareError("token_invalido", "Cloudflare no reconoce este token. Cópialo de nuevo entero o crea otro de lectura.")
      : new CloudflareError("sin_permiso", "El token no puede listar las zonas. Añádele el permiso Zone > Zone > Read y vuelve a pegarlo.");
  }
  if (error instanceof QuotaExceededError) return new CloudflareError("limite", "Cloudflare ha limitado las peticiones. Inténtalo de nuevo en unos minutos.");
  if (error instanceof NotFoundError) return new CloudflareError("zona_no_disponible", "Cloudflare no encuentra ese recurso. Recarga la lista de zonas.");
  if (error instanceof TransientError) return new CloudflareError("no_disponible", "Cloudflare no ha respondido bien. Inténtalo de nuevo en unos minutos.");
  throw error;
}

function pedidor(deps: CloudflareZoneDeps, scope: ConnectorScope, token: string) {
  const requester = createGuardedRequester({
    db: deps.db,
    module: "analiticas",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: () => `Bearer ${token}`,
  });
  return async (url: string): Promise<unknown> => {
    const r = await requester(scope, { url });
    if (r.status < 200 || r.status >= 300) {
      if (r.status === 401 || r.status === 403) throw new AuthExpiredError("Cloudflare rechazó el token.", r.status);
      if (r.status === 429) throw new QuotaExceededError("Límite de Cloudflare.", r.status);
      throw new TransientError("Fallo de Cloudflare.", r.status);
    }
    try {
      return JSON.parse(r.body);
    } catch {
      return undefined;
    }
  };
}

/** Comprueba que el token está activo. Un token que no llega a estar activo (caducado, desactivado) se rechaza. */
async function verificar(pedir: (url: string) => Promise<unknown>): Promise<void> {
  try {
    const valido = verifySchema.safeParse(await pedir("https://api.cloudflare.com/client/v4/user/tokens/verify"));
    if (!valido.success) throw new CloudflareError("respuesta_no_valida", "Cloudflare devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
    if (!valido.data.success || valido.data.result?.status !== "active") throw new CloudflareError("token_invalido", "El token de Cloudflare no está activo (caducado o desactivado). Crea otro de lectura.");
  } catch (error) {
    throw aviso(error, "verificar");
  }
}

async function zonas(pedir: (url: string) => Promise<unknown>): Promise<CloudflareZone[]> {
  const todas: CloudflareZone[] = [];
  try {
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina += 1) {
      const valido = zonesSchema.safeParse(await pedir(`https://api.cloudflare.com/client/v4/zones?page=${pagina}&per_page=50`));
      if (!valido.success || !valido.data.success) throw new CloudflareError("respuesta_no_valida", "Cloudflare devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
      todas.push(...valido.data.result.map((z) => ({ zoneId: z.id, name: z.name, status: z.status, accountName: z.account?.name ?? "" })));
      if (pagina >= (valido.data.result_info?.total_pages ?? 1)) break;
    }
  } catch (error) {
    throw aviso(error, "zonas");
  }
  return todas;
}

export interface CloudflareScope {
  workspaceId: string;
  siteId: string;
  /** Token pegado en la interfaz; solo vive en memoria durante la llamada. */
  token: string;
}

/** Verifica el token y lista las zonas a las que da acceso. Nada se guarda. */
export async function listCloudflareZones(deps: CloudflareZoneDeps, input: CloudflareScope): Promise<CloudflareZone[]> {
  const pedir = pedidor(deps, { workspaceId: input.workspaceId, siteId: input.siteId }, input.token);
  await verificar(pedir);
  return zonas(pedir);
}

const haceUtc = (ahora: Date, dias: number) => new Date(ahora.getTime() - dias * 86_400_000).toISOString().slice(0, 10);

/**
 * Enlaza una zona a una web: verifica el token, comprueba que la zona está entre las que ve, guarda el token cifrado
 * en la conexión (no en una cuenta) y pide el relleno inicial con un `INSERT` en `sync_request`. Nada se escribe en Cloudflare.
 */
export async function linkCloudflareZone(deps: CloudflareZoneDeps, input: CloudflareScope & { zoneId: string }): Promise<{ connection: ConnectionSummary; backfillRequested: true }> {
  if (!ID_ZONA.test(input.zoneId)) throw new CloudflareError("zona_no_disponible", "La zona elegida no tiene un identificador válido. Vuelve a elegirla de la lista.");
  const data = deps.getData(input.workspaceId);
  if (!(await data.sites.get(input.siteId))) throw new SiteNotFoundError();
  const zona = (await listCloudflareZones(deps, input)).find((z) => z.zoneId === input.zoneId);
  if (!zona) throw new CloudflareError("zona_no_disponible", "Esa zona no está disponible con este token. Comprueba que el token incluye la zona y recarga la lista.");

  const connection = await data.connections.linkWithCredentials({
    siteId: input.siteId,
    source: "cloudflare",
    credentials: input.token,
    resourceId: zona.zoneId,
    resourceLabel: zona.name,
    resourceMeta: { zoneName: zona.name, zoneStatus: zona.status, accountName: zona.accountName },
    dayBasis: CF_DAY_BASIS,
  });
  const ahora = (deps.now ?? (() => new Date()))();
  await data.syncRequests.create({ siteId: input.siteId, source: "cloudflare", kind: "relleno", range: { rangeFrom: haceUtc(ahora, BACKFILL_DAYS), rangeTo: haceUtc(ahora, 1) } });
  (deps.logger ?? getLogger()).info({ evento: "cloudflare.zona.enlazada", workspaceId: input.workspaceId, siteId: input.siteId, connectionId: connection.id }, "Zona de Cloudflare enlazada");
  return { connection, backfillRequested: true };
}

/** Desvincula Cloudflare de una web: la conexión pasa a `revoked`, se descarta el token y se conservan las métricas. */
export async function unlinkCloudflareZone(deps: CloudflareZoneDeps, input: { workspaceId: string; connectionId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const conexion = await data.connections.get(input.connectionId);
  if (!conexion || conexion.source !== "cloudflare") throw new ConnectionNotFoundError();
  await data.connections.setStatus(conexion.id, "revoked");
  await data.connections.clearCredentials(conexion.id);
  (deps.logger ?? getLogger()).info({ evento: "cloudflare.zona.desvinculada", workspaceId: input.workspaceId, siteId: conexion.siteId, connectionId: conexion.id }, "Cloudflare desvinculado");
}
