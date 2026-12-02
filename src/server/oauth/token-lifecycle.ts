import { sql } from "drizzle-orm";
import type { Logger } from "pino";
import { AuthExpiredError } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { getLogger } from "../logger";

/** Antelación con la que avisa la regla `token_por_caducar`. */
export const TOKEN_EXPIRY_WARNING_DAYS = 7;

export interface TokenLifecycleDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  logger?: Logger;
}

/** Contenido descifrado de una cuenta de Meta o TikTok. Solo vive en memoria durante la llamada. */
export interface StoredTokens {
  access_token: string;
  refresh_token?: string;
}

export interface RefreshResult {
  tokens: StoredTokens;
  expiresAt: Date | null;
}

function parseStored(sellado: string | undefined): StoredTokens {
  let json: unknown;
  try {
    json = sellado ? JSON.parse(sellado) : undefined;
  } catch {
    json = undefined;
  }
  const token = (json as { access_token?: unknown } | undefined)?.access_token;
  if (typeof token !== "string" || token === "") throw new AuthExpiredError("La cuenta no tiene credenciales guardadas.");
  const refresh = (json as { refresh_token?: unknown }).refresh_token;
  return { access_token: token, ...(typeof refresh === "string" && refresh !== "" ? { refresh_token: refresh } : {}) };
}

/** Cuentas cuyo token caduca dentro de la ventana de aviso (o ya ha caducado). Las que no caducan no aparecen. */
export function accountsWithExpiringToken<T extends { tokenExpiresAt: Date | null; status: string; enabled: boolean }>(
  cuentas: T[],
  ahora: Date,
  dias: number = TOKEN_EXPIRY_WARNING_DAYS,
): T[] {
  const limite = ahora.getTime() + dias * 86_400_000;
  return cuentas.filter((c) => c.status === "activa" && c.enabled && c.tokenExpiresAt !== null && c.tokenExpiresAt.getTime() <= limite);
}

/**
 * Ciclo de vida de los tokens de Meta y TikTok: lectura de las credenciales de una cuenta viva,
 * baja de la cuenta cuando la plataforma rechaza el token y renovación bajo un bloqueo por cuenta.
 * Ningún mensaje ni log lleva el token.
 */
export function createTokenLifecycle(deps: TokenLifecycleDeps) {
  const log = () => deps.logger ?? getLogger();

  /** Credenciales de una cuenta activa y habilitada; si no lo está, lanza `AuthExpired` sin salir a la red. */
  async function readTokens(workspaceId: string, accountId: string): Promise<StoredTokens> {
    const data = deps.getData(workspaceId);
    const cuenta = await data.providerAccounts.get(accountId);
    if (!cuenta || cuenta.status !== "activa" || !cuenta.enabled) throw new AuthExpiredError("La cuenta no está activa: hay que volver a conectarla.");
    return parseStored(await data.providerAccounts.readCredentials(accountId));
  }

  /**
   * La plataforma ha rechazado el token (`AuthExpired`): la cuenta pasa a `error` y deja de leerse
   * hasta reconectar. Devuelve si este error era de autenticación. Es condicional a `activa`, así
   * que dos trabajos simultáneos lo aplican una sola vez.
   */
  async function handleFailure(workspaceId: string, accountId: string, error: unknown): Promise<boolean> {
    if (!(error instanceof AuthExpiredError)) return false;
    if (await deps.getData(workspaceId).providerAccounts.markErrorIfActive(accountId)) {
      log().warn({ evento: "oauth.token-rechazado", workspaceId, accountId }, "La plataforma ha rechazado el token: cuenta en error");
    }
    return true;
  }

  const enCurso = new Map<string, Promise<StoredTokens>>();

  /**
   * Renueva el token. `usado` es el token con el que falló la llamada: si la cuenta ya guarda otro, alguien lo
   * renovó y se devuelve ese sin llamar a la plataforma. La llamada de red va fuera de cualquier transacción:
   * las renovaciones simultáneas de este proceso comparten una sola, y el bloqueo por cuenta solo cubre la
   * comprobación final y la escritura, así que entre procesos gana la primera escritura y las demás la descartan.
   */
  function renew(workspaceId: string, accountId: string, usado: string, refresh: (actual: StoredTokens) => Promise<RefreshResult>): Promise<StoredTokens> {
    const clave = `${workspaceId}:${accountId}:${usado}`;
    const previa = enCurso.get(clave);
    if (previa) return previa;
    const trabajo = (async () => {
      const actual = await readTokens(workspaceId, accountId);
      if (actual.access_token !== usado) return actual;
      let nuevo: RefreshResult;
      try {
        nuevo = await refresh(actual);
      } catch (error) {
        await handleFailure(workspaceId, accountId, error);
        throw error;
      }
      return deps.db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`token:${workspaceId}:${accountId}`}, 0))`);
        const vigente = await readTokens(workspaceId, accountId);
        if (vigente.access_token !== usado) return vigente;
        const data = deps.getData(workspaceId);
        await data.providerAccounts.replaceCredentials(accountId, JSON.stringify(nuevo.tokens));
        await data.providerAccounts.setTokenExpiry(accountId, nuevo.expiresAt);
        return nuevo.tokens;
      });
    })().finally(() => enCurso.delete(clave));
    enCurso.set(clave, trabajo);
    return trabajo;
  }

  return { readTokens, handleFailure, renew };
}

export type TokenLifecycle = ReturnType<typeof createTokenLifecycle>;
