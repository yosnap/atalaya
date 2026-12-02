import type { Logger } from "pino";
import { z } from "zod";
import { createGuardedRequester, type ConnectorTransport } from "../connectors/connector";
import { withReadAllowlist } from "../connectors/read-endpoints";
import { AuthExpiredError, TransientError, errorFromStatus } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { getLogger } from "../logger";
import { GOOGLE_TOKEN_URL, type GoogleOAuthConfig } from "./google-config";

const MARGEN_MS = 60_000;

const respuestaDeToken = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().default(3600),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().default(""),
});
export type GoogleTokenResponse = z.infer<typeof respuestaDeToken>;

export interface GoogleTokenDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  config: GoogleOAuthConfig;
  transport: ConnectorTransport;
  logger?: Logger;
  now?: () => number;
  /** Módulo cuyo cerrojo vigila la renovación. Por defecto `analiticas`; Google Ads usa `campanas`. */
  module?: "analiticas" | "campanas";
}

/** Interpreta la respuesta del endpoint de token. El error nunca incluye el cuerpo (puede llevar secretos). */
export function parseTokenResponse(status: number, body: string): { ok: true; token: GoogleTokenResponse } | { ok: false; error: Error; grantError: string | undefined } {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    json = undefined;
  }
  if (status >= 200 && status < 300) {
    const valido = respuestaDeToken.safeParse(json);
    if (valido.success) return { ok: true, token: valido.data };
    return { ok: false, error: new TransientError("Respuesta de token no válida.", status), grantError: undefined };
  }
  const grantError = typeof json === "object" && json !== null && typeof (json as { error?: unknown }).error === "string" ? (json as { error: string }).error : undefined;
  return { ok: false, error: errorFromStatus(status) ?? new TransientError("Respuesta inesperada.", status), grantError };
}

/**
 * Único punto de renovación del access token de Google. El access token vive solo en la memoria de
 * este proceso (la web y el trabajador renuevan cada uno por su cuenta) y nunca se escribe en la base
 * de datos ni en los logs. Las renovaciones simultáneas de una cuenta se funden en una sola.
 */
export function createGoogleTokenManager(deps: GoogleTokenDeps) {
  const reloj = deps.now ?? Date.now;
  const log = () => deps.logger ?? getLogger();
  const cache = new Map<string, { token: string; expiraEn: number }>();
  const enCurso = new Map<string, Promise<string>>();
  // Cuenta cuántas veces se ha olvidado una cuenta: una renovación que empezó antes no vuelve a dejar su token en la caché.
  const olvidos = new Map<string, number>();
  const requester = createGuardedRequester({ db: deps.db, module: deps.module ?? "analiticas", transport: withReadAllowlist(deps.transport) });

  async function renovar(workspaceId: string, accountId: string): Promise<string> {
    const claveCuenta = `${workspaceId}:${accountId}`;
    const olvidosAlEmpezar = olvidos.get(claveCuenta) ?? 0;
    const data = deps.getData(workspaceId);
    const cuenta = await data.providerAccounts.get(accountId);
    if (!cuenta || cuenta.provider !== "google" || cuenta.status !== "activa" || !cuenta.enabled) {
      throw new AuthExpiredError("La cuenta de Google no está activa.");
    }
    const sellado = await data.providerAccounts.readCredentials(accountId);
    const refreshToken = sellado ? (JSON.parse(sellado) as { refresh_token?: string }).refresh_token : undefined;
    if (!refreshToken) throw new AuthExpiredError("La cuenta de Google no tiene credenciales.");

    const respuesta = await requester(
      { workspaceId },
      {
        url: GOOGLE_TOKEN_URL,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
          client_id: deps.config.clientId,
          client_secret: deps.config.clientSecret,
        }).toString(),
      },
    );
    const resultado = parseTokenResponse(respuesta.status, respuesta.body);
    if (!resultado.ok) {
      if (respuesta.status === 400 && resultado.grantError === "invalid_grant") {
        await marcarInvalida(workspaceId, accountId, refreshToken);
        throw new AuthExpiredError("Google ha invalidado la autorización: hay que volver a conectar.", 400);
      }
      throw resultado.error;
    }
    if ((olvidos.get(claveCuenta) ?? 0) === olvidosAlEmpezar) cache.set(claveCuenta, { token: resultado.token.access_token, expiraEn: reloj() + resultado.token.expires_in * 1000 });
    return resultado.token.access_token;
  }

  /**
   * `invalid_grant`: la cuenta y sus conexiones activas pasan a `error`. Si mientras tanto se reconectó
   * (el refresh token ya es otro), no se marca nada. El cambio es condicional a `activa`, así que
   * dos renovaciones simultáneas lo aplican una sola vez.
   */
  async function marcarInvalida(workspaceId: string, accountId: string, refreshUsado: string): Promise<void> {
    const data = deps.getData(workspaceId);
    const actual = await data.providerAccounts.readCredentials(accountId);
    const refreshActual = actual ? (JSON.parse(actual) as { refresh_token?: string }).refresh_token : undefined;
    cache.delete(`${workspaceId}:${accountId}`);
    if (refreshActual !== refreshUsado) return;
    if (await data.providerAccounts.markErrorIfActive(accountId)) {
      const conexiones = await data.connections.setStatusByAccount(accountId, "error", { desde: "active", errorCode: "auth_expirada" });
      log().warn({ evento: "oauth.google.invalid_grant", workspaceId, accountId, conexiones }, "Google ha invalidado la autorización de la cuenta");
    }
  }

  return {
    /** Valor de `Authorization` (`Bearer ...`) para una cuenta; renueva si hace falta. */
    async getAuthorization(workspaceId: string, accountId: string): Promise<string> {
      const clave = `${workspaceId}:${accountId}`;
      const guardado = cache.get(clave);
      if (guardado && guardado.expiraEn - MARGEN_MS > reloj()) return `Bearer ${guardado.token}`;
      let promesa = enCurso.get(clave);
      if (!promesa) {
        promesa = renovar(workspaceId, accountId).finally(() => enCurso.delete(clave));
        enCurso.set(clave, promesa);
      }
      return `Bearer ${await promesa}`;
    },
    forget(workspaceId: string, accountId: string): void {
      const clave = `${workspaceId}:${accountId}`;
      olvidos.set(clave, (olvidos.get(clave) ?? 0) + 1);
      cache.delete(clave);
    },
  };
}

export type GoogleTokenManager = ReturnType<typeof createGoogleTokenManager>;
