import type { Logger } from "pino";
import { z } from "zod";
import { ModuleDisabledError, createGuardedRequester, type ConnectorTransport } from "../connectors/connector";
import { withReadAllowlist } from "../connectors/read-endpoints";
import { ProviderAccountNotFoundError } from "../db/errors";
import { isModuleActive, type Database, type WorkspaceData } from "../db";
import { getLogger } from "../logger";
import {
  GOOGLE_ADS_SCOPE,
  GOOGLE_RESOURCE_SCOPES,
  GOOGLE_REVOKE_URL,
  GOOGLE_STATE_TTL_MS,
  GOOGLE_TOKEN_URL,
  GOOGLE_USERINFO_URL,
  adsRedirectUri,
  buildAdsAuthorizationUrl,
  buildAuthorizationUrl,
  hashState,
  newPkce,
  newState,
  type GoogleOAuthConfig,
} from "./google-config";
import { parseTokenResponse, type GoogleTokenManager } from "./google-tokens";

/** Resultado que se devuelve a la pantalla en `?google=`; la pantalla que lo muestra es de la interfaz de conexiones. */
export type GoogleResult = "conectada" | "parcial" | "denegada" | "error" | "modulo_apagado" | "no_configurado" | "ads_conectada" | "ads_sin_permiso" | "ads_no_configurado";

export interface GoogleOAuthDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  /** Sin cliente OAuth de lectura en el entorno, la conexión con Google está desactivada. */
  config: GoogleOAuthConfig | undefined;
  transport: ConnectorTransport;
  tokens?: Pick<GoogleTokenManager, "forget">;
  /** Hay `GOOGLE_ADS_DEVELOPER_TOKEN`: sin él Google Ads queda desactivado. */
  adsEnabled?: boolean;
  logger?: Logger;
  now?: () => Date;
}

const userinfo = z.object({ email: z.string().email() });

function flow(deps: GoogleOAuthDeps) {
  return {
    log: deps.logger ?? getLogger(),
    ahora: deps.now ?? (() => new Date()),
    transport: withReadAllowlist(deps.transport),
  };
}

const parseRefresh = (sellado: string | undefined) => (sellado ? (JSON.parse(sellado) as { refresh_token?: string }).refresh_token : undefined);

/**
 * Inicio del consentimiento. Guarda el `state` (solo su huella) y el verificador PKCE cifrado, ligados al
 * usuario y al espacio, y devuelve la URL de Google. `prompt=consent` solo cuando no hay una cuenta activa con
 * credenciales; si ya la hay se elige cuenta sin repetir el consentimiento.
 */
export async function startGoogleConnection(
  deps: GoogleOAuthDeps,
  input: { userId: string; workspaceId: string; returnTo: string },
): Promise<{ ok: true; url: string } | { ok: false; result: GoogleResult }> {
  if (!deps.config) return { ok: false, result: "no_configurado" };
  if (!(await isModuleActive(deps.db, { workspaceId: input.workspaceId, module: "analiticas" }))) return { ok: false, result: "modulo_apagado" };

  const { ahora } = flow(deps);
  const data = deps.getData(input.workspaceId);
  const cuentas = await data.providerAccounts.list("google");
  const conectada = cuentas.some((c) => c.status === "activa" && c.hasCredentials);

  const state = newState();
  const { codeVerifier, codeChallenge } = newPkce();
  await data.oauthStates.create({
    stateHash: hashState(state),
    userId: input.userId,
    codeVerifier,
    returnTo: input.returnTo,
    expiresAt: new Date(ahora().getTime() + GOOGLE_STATE_TTL_MS),
  });
  return { ok: true, url: buildAuthorizationUrl(deps.config, { state, codeChallenge, prompt: conectada ? "select_account" : "consent" }) };
}

export interface GoogleCallbackInput {
  userId: string;
  workspaceId: string;
  state: string | null;
  code: string | null;
  /** Parámetro `error` de Google (por ejemplo, `access_denied`). */
  error: string | null;
}

/** Vuelta de Google. Devuelve el resultado y la ruta interna a la que volver; nunca lanza por un fallo de Google. */
export async function completeGoogleConnection(deps: GoogleOAuthDeps, input: GoogleCallbackInput): Promise<{ result: GoogleResult; returnTo: string | undefined }> {
  const { log, ahora, transport } = flow(deps);
  const contexto = { workspaceId: input.workspaceId, userId: input.userId };
  if (!deps.config) return { result: "no_configurado", returnTo: undefined };
  if (!input.state) {
    log.warn({ evento: "oauth.google.state_rechazado", causa: "ausente", ...contexto }, "Vuelta de Google sin state");
    return { result: "error", returnTo: undefined };
  }

  const data = deps.getData(input.workspaceId);
  const consumido = await data.oauthStates.consume({ stateHash: hashState(input.state), userId: input.userId, now: ahora() });
  if (!consumido.ok) {
    log.warn({ evento: "oauth.google.state_rechazado", causa: consumido.reason, ...contexto }, "State de OAuth rechazado");
    return { result: "error", returnTo: undefined };
  }
  const returnTo = consumido.returnTo;

  if (input.error) {
    const denegada = input.error === "access_denied";
    log.warn({ evento: denegada ? "oauth.google.denegada" : "oauth.google.error_de_google", error: input.error.slice(0, 80), ...contexto }, "Google no concedió el acceso");
    return { result: denegada ? "denegada" : "error", returnTo };
  }
  if (!input.code) {
    log.warn({ evento: "oauth.google.sin_codigo", ...contexto }, "Vuelta de Google sin código");
    return { result: "error", returnTo };
  }

  try {
    const requester = createGuardedRequester({ db: deps.db, module: "analiticas", transport });
    const respuesta = await requester(
      { workspaceId: input.workspaceId },
      {
        url: GOOGLE_TOKEN_URL,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: deps.config.redirectUri,
          client_id: deps.config.clientId,
          client_secret: deps.config.clientSecret,
          code_verifier: consumido.codeVerifier,
        }).toString(),
      },
    );
    const token = parseTokenResponse(respuesta.status, respuesta.body);
    if (!token.ok) {
      log.warn({ evento: "oauth.google.intercambio_fallido", estado: respuesta.status, error: token.grantError, ...contexto }, "Google rechazó el intercambio del código");
      return { result: "error", returnTo };
    }

    const bearer = `Bearer ${token.token.access_token}`;
    const lectorDePerfil = createGuardedRequester({ db: deps.db, module: "analiticas", transport, getAuthorization: () => bearer });
    const perfil = await lectorDePerfil({ workspaceId: input.workspaceId }, { url: GOOGLE_USERINFO_URL });
    const correo = perfil.status === 200 ? userinfo.safeParse(safeJson(perfil.body)) : undefined;
    if (!correo?.success) {
      log.warn({ evento: "oauth.google.perfil_fallido", estado: perfil.status, ...contexto }, "No se pudo leer el correo de la cuenta de Google");
      return { result: "error", returnTo };
    }
    const email = correo.data.email.toLowerCase();
    const concedidos = token.token.scope.split(" ").filter(Boolean);
    const completa = GOOGLE_RESOURCE_SCOPES.every((alcance) => concedidos.includes(alcance));
    const refresh = token.token.refresh_token;

    const previa = (await data.providerAccounts.list("google")).find((c) => c.accountEmail?.toLowerCase() === email);
    if (previa) {
      if (!refresh && !previa.hasCredentials) {
        log.warn({ evento: "oauth.google.sin_refresh_token", ...contexto }, "Google no devolvió refresh token");
        return { result: "error", returnTo };
      }
      await data.providerAccounts.reconnect(previa.id, {
        ...(refresh ? { credentials: JSON.stringify({ refresh_token: refresh }) } : {}),
        scopesGranted: concedidos,
        accountEmail: email,
      });
      await data.connections.setStatusByAccount(previa.id, "active", { desde: "error" });
      deps.tokens?.forget(input.workspaceId, previa.id);
    } else {
      if (!refresh) {
        log.warn({ evento: "oauth.google.sin_refresh_token", ...contexto }, "Google no devolvió refresh token");
        return { result: "error", returnTo };
      }
      await data.providerAccounts.create({
        provider: "google",
        label: email,
        accountEmail: email,
        scopesGranted: concedidos,
        createdBy: input.userId,
        credentials: JSON.stringify({ refresh_token: refresh }),
      });
    }
    log.info({ evento: "oauth.google.conectada", completa, ...contexto }, "Cuenta de Google conectada");
    return { result: completa ? "conectada" : "parcial", returnTo };
  } catch (error) {
    if (error instanceof ModuleDisabledError) return { result: "modulo_apagado", returnTo };
    log.error({ evento: "oauth.google.callback_fallido", err: error instanceof Error ? { name: error.name } : undefined, ...contexto }, "Fallo al completar la conexión con Google");
    return { result: "error", returnTo };
  }
}

/** Inicio del consentimiento incremental de Google Ads: solo con el módulo `campanas` activo y el developer token configurado. */
export async function startGoogleAdsConnection(
  deps: GoogleOAuthDeps,
  input: { userId: string; workspaceId: string; returnTo: string },
): Promise<{ ok: true; url: string } | { ok: false; result: GoogleResult }> {
  if (!deps.config) return { ok: false, result: "no_configurado" };
  if (!deps.adsEnabled) return { ok: false, result: "ads_no_configurado" };
  if (!(await isModuleActive(deps.db, { workspaceId: input.workspaceId, module: "campanas" }))) return { ok: false, result: "modulo_apagado" };
  const { ahora } = flow(deps);
  const state = newState();
  const { codeVerifier, codeChallenge } = newPkce();
  await deps.getData(input.workspaceId).oauthStates.create({
    stateHash: hashState(state),
    userId: input.userId,
    codeVerifier,
    returnTo: input.returnTo,
    expiresAt: new Date(ahora().getTime() + GOOGLE_STATE_TTL_MS),
  });
  return { ok: true, url: buildAdsAuthorizationUrl(deps.config, { state, codeChallenge }) };
}

/**
 * Vuelta del consentimiento de Ads. Comprueba que `adwords` está concedido: si no, error concreto y la
 * cuenta no se marca. Con el correo de la cuenta ya conectada de Google actualiza su refresh token y sus
 * alcances; si no existía, la crea.
 */
export async function completeGoogleAdsConnection(deps: GoogleOAuthDeps, input: GoogleCallbackInput): Promise<{ result: GoogleResult; returnTo: string | undefined }> {
  const { log, ahora, transport } = flow(deps);
  const contexto = { workspaceId: input.workspaceId, userId: input.userId };
  if (!deps.config) return { result: "no_configurado", returnTo: undefined };
  if (!deps.adsEnabled) return { result: "ads_no_configurado", returnTo: undefined };
  if (!input.state) {
    log.warn({ evento: "oauth.google_ads.state_rechazado", causa: "ausente", ...contexto }, "Vuelta de Google Ads sin state");
    return { result: "error", returnTo: undefined };
  }
  const data = deps.getData(input.workspaceId);
  const consumido = await data.oauthStates.consume({ stateHash: hashState(input.state), userId: input.userId, now: ahora() });
  if (!consumido.ok) {
    log.warn({ evento: "oauth.google_ads.state_rechazado", causa: consumido.reason, ...contexto }, "State de OAuth rechazado");
    return { result: "error", returnTo: undefined };
  }
  const returnTo = consumido.returnTo;
  if (input.error) {
    log.warn({ evento: "oauth.google_ads.no_concedido", error: input.error.slice(0, 80), ...contexto }, "Google no concedió el acceso a Ads");
    return { result: input.error === "access_denied" ? "denegada" : "error", returnTo };
  }
  if (!input.code) return { result: "error", returnTo };

  try {
    const requester = createGuardedRequester({ db: deps.db, module: "campanas", transport });
    const respuesta = await requester(
      { workspaceId: input.workspaceId },
      {
        url: GOOGLE_TOKEN_URL,
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: adsRedirectUri(deps.config),
          client_id: deps.config.clientId,
          client_secret: deps.config.clientSecret,
          code_verifier: consumido.codeVerifier,
        }).toString(),
      },
    );
    const token = parseTokenResponse(respuesta.status, respuesta.body);
    if (!token.ok) {
      log.warn({ evento: "oauth.google_ads.intercambio_fallido", estado: respuesta.status, error: token.grantError, ...contexto }, "Google rechazó el intercambio del código de Ads");
      return { result: "error", returnTo };
    }
    const concedidos = token.token.scope.split(" ").filter(Boolean);
    if (!concedidos.includes(GOOGLE_ADS_SCOPE)) {
      log.warn({ evento: "oauth.google_ads.sin_alcance", ...contexto }, "Google no concedió el alcance de Ads");
      return { result: "ads_sin_permiso", returnTo };
    }
    const refresh = token.token.refresh_token;
    if (!refresh) {
      log.warn({ evento: "oauth.google_ads.sin_refresh_token", ...contexto }, "Google no devolvió refresh token");
      return { result: "error", returnTo };
    }
    const bearer = `Bearer ${token.token.access_token}`;
    const lectorDePerfil = createGuardedRequester({ db: deps.db, module: "campanas", transport, getAuthorization: () => bearer });
    const perfil = await lectorDePerfil({ workspaceId: input.workspaceId }, { url: GOOGLE_USERINFO_URL });
    const correo = perfil.status === 200 ? userinfo.safeParse(safeJson(perfil.body)) : undefined;
    if (!correo?.success) {
      log.warn({ evento: "oauth.google_ads.perfil_fallido", estado: perfil.status, ...contexto }, "No se pudo leer el correo de la cuenta de Google");
      return { result: "error", returnTo };
    }
    const email = correo.data.email.toLowerCase();
    const previa = (await data.providerAccounts.list("google")).find((c) => c.accountEmail?.toLowerCase() === email);
    const alcances = [...new Set([...(previa?.scopesGranted ?? []), ...concedidos])];
    if (previa) {
      await data.providerAccounts.reconnect(previa.id, { credentials: JSON.stringify({ refresh_token: refresh }), scopesGranted: alcances, accountEmail: email });
      deps.tokens?.forget(input.workspaceId, previa.id);
    } else {
      await data.providerAccounts.create({ provider: "google", label: email, accountEmail: email, scopesGranted: alcances, createdBy: input.userId, credentials: JSON.stringify({ refresh_token: refresh }) });
    }
    log.info({ evento: "oauth.google_ads.conectada", ...contexto }, "Google Ads conectado");
    return { result: "ads_conectada", returnTo };
  } catch (error) {
    if (error instanceof ModuleDisabledError) return { result: "modulo_apagado", returnTo };
    log.error({ evento: "oauth.google_ads.callback_fallido", err: error instanceof Error ? { name: error.name } : undefined, ...contexto }, "Fallo al completar la conexión con Google Ads");
    return { result: "error", returnTo };
  }
}

function safeJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

/**
 * Desconecta una cuenta de Google: la deja `revocada` sin credenciales, pasa sus conexiones a `revoked` y
 * conserva las métricas. Los trabajos pendientes se descartan solos (el motor aborta si la cuenta no está
 * activa). Después revoca el token en Google; si el módulo está apagado o Google falla, la desconexión local
 * se mantiene y se informa con `revocadaEnGoogle: false`. No borra nada en Google.
 */
export async function disconnectGoogleAccount(
  deps: GoogleOAuthDeps,
  input: { workspaceId: string; accountId: string },
): Promise<{ revocadaEnGoogle: boolean }> {
  const { log, transport } = flow(deps);
  const data = deps.getData(input.workspaceId);
  const cuenta = await data.providerAccounts.get(input.accountId);
  if (!cuenta || cuenta.provider !== "google") throw new ProviderAccountNotFoundError();
  const refresh = parseRefresh(await data.providerAccounts.readCredentials(input.accountId));

  await data.providerAccounts.markRevoked(input.accountId);
  await data.connections.setStatusByAccount(input.accountId, "revoked");
  deps.tokens?.forget(input.workspaceId, input.accountId);

  if (!refresh) return { revocadaEnGoogle: false };
  try {
    const requester = createGuardedRequester({ db: deps.db, module: "analiticas", transport });
    const respuesta = await requester(
      { workspaceId: input.workspaceId },
      { url: GOOGLE_REVOKE_URL, method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refresh }).toString() },
    );
    const revocada = respuesta.status >= 200 && respuesta.status < 300;
    if (!revocada) log.warn({ evento: "oauth.google.revocacion_fallida", estado: respuesta.status, workspaceId: input.workspaceId, accountId: input.accountId }, "Google no confirmó la revocación");
    return { revocadaEnGoogle: revocada };
  } catch (error) {
    log.warn(
      { evento: "oauth.google.revocacion_no_enviada", causa: error instanceof ModuleDisabledError ? "modulo-apagado" : "error", workspaceId: input.workspaceId, accountId: input.accountId },
      "La revocación en Google no se envió",
    );
    return { revocadaEnGoogle: false };
  }
}
