import type { Logger } from "pino";
import { checkScope, type Scope } from "../../shared/scopes";
import { findApiKeyByHash, touchApiKey, type Database } from "../db";
import { getLogger } from "../logger";
import { hashApiKey, isWellFormedApiKey } from "./api-key-format";

/** Causa interna de un rechazo; solo va al log. Al cliente le llega un único mensaje por tipo. */
export type RejectionCause = "sin-cabecera" | "esquema-no-bearer" | "formato-invalido" | "desconocida" | "revocada" | "caducada";

export interface ApiKeyGrant {
  ok: true;
  keyId: string;
  workspaceId: string;
  scopes: Scope[];
}

export interface ApiKeyRejection {
  ok: false;
  status: 401;
  cause: RejectionCause;
  message: string;
}

export type ApiKeyResult = ApiKeyGrant | ApiKeyRejection;

export interface AuthenticateInput {
  headers: Headers;
  /** Ruta o herramienta que se intenta usar, para el log. */
  route: string;
  ip?: string | null;
}

export interface AuthenticateDeps {
  db: Database;
  logger?: Logger;
  now?: () => Date;
}

const MESSAGES: Record<RejectionCause, string> = {
  "sin-cabecera": "Falta la clave de API. Envíala en la cabecera Authorization con el formato «Bearer atl_...».",
  "esquema-no-bearer": "La cabecera Authorization debe usar el esquema Bearer: «Bearer atl_...».",
  "formato-invalido": "La clave de API no tiene un formato válido.",
  desconocida: "La clave de API no es válida.",
  revocada: "La clave de API ha sido revocada.",
  caducada: "La clave de API ha caducado.",
};

/**
 * Único módulo de autenticación de claves, compartido por la API y el MCP: dada una petición,
 * resuelve el espacio y los alcances desde la clave o la rechaza y deja constancia en el log.
 * La clave solo se lee de `Authorization: Bearer`, nunca de la URL.
 */
export async function authenticateApiKey(input: AuthenticateInput, deps: AuthenticateDeps): Promise<ApiKeyResult> {
  const log = deps.logger ?? getLogger();
  const ahora = deps.now?.() ?? new Date();

  const rechazar = (cause: RejectionCause, extra: Record<string, unknown> = {}): ApiKeyRejection => {
    log.warn(
      { evento: "claves.rechazo", ruta: input.route, causa: cause, ip: input.ip ?? null, ...extra },
      "Petición rechazada por la clave de API",
    );
    return { ok: false, status: 401, cause, message: MESSAGES[cause] };
  };

  const cabecera = input.headers.get("authorization");
  if (!cabecera) return rechazar("sin-cabecera");
  const [esquema, clave, ...resto] = cabecera.trim().split(/\s+/);
  if (esquema?.toLowerCase() !== "bearer" || !clave || resto.length > 0) return rechazar("esquema-no-bearer");
  if (!isWellFormedApiKey(clave)) return rechazar("formato-invalido");

  const hash = hashApiKey(clave);
  const almacenada = await findApiKeyByHash(deps.db, hash);
  // La búsqueda es por igualdad del hash en la base, sobre un valor ya derivado con SHA-256.
  if (!almacenada) return rechazar("desconocida");

  const contexto = { claveId: almacenada.id, espacio: almacenada.workspaceId };
  if (almacenada.revokedAt) return rechazar("revocada", contexto);
  if (almacenada.expiresAt && almacenada.expiresAt <= ahora) return rechazar("caducada", contexto);

  await touchApiKey(deps.db, almacenada.id, ahora).catch((error: unknown) =>
    log.error({ err: error, ...contexto }, "No se pudo anotar el último uso de la clave"),
  );
  return { ok: true, keyId: almacenada.id, workspaceId: almacenada.workspaceId, scopes: almacenada.scopes };
}

export type ScopeCheck = { ok: true } | { ok: false; status: 403; message: string };

/** Comprueba el alcance de una clave ya autenticada y registra el rechazo (403). */
export function requireScope(
  grant: ApiKeyGrant,
  required: Scope,
  route: string,
  logger: Logger = getLogger(),
): ScopeCheck {
  const decision = checkScope(grant.scopes, required);
  if (decision.allowed) return { ok: true };
  logger.warn(
    { evento: "claves.rechazo", ruta: route, causa: "alcance-insuficiente", claveId: grant.keyId, espacio: grant.workspaceId, requerido: required },
    "Petición rechazada por alcance insuficiente",
  );
  return { ok: false, status: 403, message: `La clave no tiene el alcance «${required}» que necesita esta operación.` };
}
