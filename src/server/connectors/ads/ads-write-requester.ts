import { createGuardedRequester, type ConnectorScope, type ConnectorTransport } from "../connector";
import { withWriteAllowlist, type WriteMethod } from "../write-endpoints";
import { isIssuedWritePermit, WritePermitRequiredError, type WritePermit } from "../write-permit";
import type { AdsCredentials } from "./ads-requester";

/**
 * Petición de escritura a una plataforma de anuncios. Va por la lista cerrada de escritura, exige el permiso
 * emitido tras confirmar y nunca se reintenta sola: un reintento automático de una mutación es justo lo que no
 * queremos.
 */
export interface AdsWriteCall {
  url: string;
  method: WriteMethod;
  /** Cuerpo JSON de la mutación. */
  body: string;
  permit: WritePermit;
}

export interface AdsWriteRequesterDeps {
  transport: ConnectorTransport;
  isActive?: (scope: ConnectorScope) => Promise<boolean> | boolean;
  db?: Parameters<typeof createGuardedRequester>[0]["db"];
}

/** Respuesta de la plataforma clasificada como rechazo definitivo (no se aplicó nada). */
export class AdsWriteRejectedError extends Error {
  constructor(readonly code: string, mensaje: string) {
    super(mensaje);
    this.name = "AdsWriteRejectedError";
  }
}

/**
 * Un 4xx significa que la plataforma no aplicó el cambio (400, 401, 403, 404, 409, 429). Un 5xx o un fallo de red
 * dejan la duda de si llegó a aplicarse: se lanza un error genérico para que el servicio lo marque `dudosa`.
 */
export function clasificarErrorEscritura(status: number): AdsWriteRejectedError | undefined {
  if (status === 401) return new AdsWriteRejectedError("auth", "La credencial ha caducado o fue revocada.");
  if (status === 403) return new AdsWriteRejectedError("permiso", "La plataforma ha rechazado el permiso para este cambio.");
  if (status === 404) return new AdsWriteRejectedError("no_encontrada", "El objeto que se quiere cambiar ya no existe.");
  if (status === 409) return new AdsWriteRejectedError("conflicto", "La plataforma informa de un conflicto con el estado actual.");
  if (status === 429) return new AdsWriteRejectedError("cuota", "La plataforma ha limitado las peticiones.");
  if (status >= 400 && status < 500) return new AdsWriteRejectedError("rechazado", "La plataforma ha rechazado el cambio.");
  return undefined;
}

/** Único camino de escritura hacia las plataformas de anuncios: lista cerrada, permiso y credenciales en cabeceras. */
export function createAdsWriteRequester(deps: AdsWriteRequesterDeps) {
  if (!deps.isActive && !deps.db) throw new Error("Hace falta el cerrojo del módulo o la base de datos.");
  const transport = withWriteAllowlist(deps.transport);

  return async function escribir(scope: ConnectorScope, credenciales: AdsCredentials, llamada: AdsWriteCall): Promise<unknown> {
    if (credenciales.platform !== "google_ads" && credenciales.platform !== "meta_ads") throw new AdsWriteRejectedError("plataforma", "Esta plataforma no admite escritura todavía.");
    if (!isIssuedWritePermit(llamada.permit) || llamada.permit.workspaceId !== scope.workspaceId) throw new WritePermitRequiredError("permiso-no-valido");

    const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
    if (credenciales.platform === "google_ads") {
      headers["developer-token"] = credenciales.developerToken;
      if (credenciales.loginCustomerId) headers["login-customer-id"] = credenciales.loginCustomerId;
    }
    const pedir = createGuardedRequester({
      transport,
      ...(deps.isActive ? { isActive: deps.isActive, module: "campanas" as const } : { db: deps.db!, module: "campanas" as const }),
      getAuthorization: () => `Bearer ${credenciales.accessToken}`,
    });

    const respuesta = await pedir(scope, { url: llamada.url, method: llamada.method, headers, body: llamada.body, writePermit: llamada.permit });
    const rechazo = clasificarErrorEscritura(respuesta.status);
    if (rechazo) throw rechazo;
    if (respuesta.status < 200 || respuesta.status >= 300) throw new Error(`respuesta_${respuesta.status}`);
    try {
      return JSON.parse(respuesta.body) as unknown;
    } catch {
      return undefined;
    }
  };
}
