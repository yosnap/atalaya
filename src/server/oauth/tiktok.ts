import type { Logger } from "pino";
import { z } from "zod";
import { classifyAdsResponse, parseJson, sinSecretos } from "../connectors/ads/ads-requester";
import { ModuleDisabledError, createGuardedRequester, type ConnectorTransport } from "../connectors/connector";
import { withReadAllowlist } from "../connectors/read-endpoints";
import { AuthExpiredError } from "../connectors/source-reader";
import { ProviderAccountNotFoundError } from "../db/errors";
import { isModuleActive, type Database, type WorkspaceData } from "../db";
import { getLogger } from "../logger";
import { hashState, newState } from "./google-config";
import { TIKTOK_STATE_TTL_MS, TIKTOK_TOKEN_URL, buildTikTokAuthorizationUrl, type TikTokOAuthConfig, type TikTokResult } from "./tiktok-config";

export interface TikTokOAuthDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  /** Sin `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET` la conexión está desactivada. */
  config: TikTokOAuthConfig | undefined;
  transport: ConnectorTransport;
  logger?: Logger;
  now?: () => Date;
}

const respuestaToken = z.object({
  code: z.literal(0),
  data: z.object({
    access_token: z.string().min(1),
    advertiser_ids: z.array(z.union([z.string(), z.number()])).default([]),
    scope: z.array(z.union([z.string(), z.number()])).default([]),
  }),
});

/** Inicio de la autorización: guarda solo la huella del `state` (de un solo uso, 10 minutos) y devuelve la URL de TikTok. */
export async function startTikTokConnection(
  deps: TikTokOAuthDeps,
  input: { userId: string; workspaceId: string; returnTo: string },
): Promise<{ ok: true; url: string } | { ok: false; result: TikTokResult }> {
  if (!deps.config) return { ok: false, result: "no_configurado" };
  if (!(await isModuleActive(deps.db, { workspaceId: input.workspaceId, module: "campanas" }))) return { ok: false, result: "modulo_apagado" };
  const ahora = (deps.now ?? (() => new Date()))();
  const state = newState();
  await deps.getData(input.workspaceId).oauthStates.create({
    stateHash: hashState(state),
    userId: input.userId,
    // TikTok no usa PKCE: el campo es obligatorio en la tabla y aquí no se usa.
    codeVerifier: newState(),
    returnTo: input.returnTo,
    expiresAt: new Date(ahora.getTime() + TIKTOK_STATE_TTL_MS),
  });
  return { ok: true, url: buildTikTokAuthorizationUrl(deps.config, state) };
}

export interface TikTokCallbackInput {
  userId: string;
  workspaceId: string;
  state: string | null;
  /** `auth_code` que TikTok añade a la vuelta. */
  authCode: string | null;
  /** Parámetro `error` de TikTok si el usuario no autorizó. */
  error: string | null;
}

/** Vuelta de TikTok. Nunca lanza por un fallo de TikTok; devuelve el resultado y la ruta interna a la que volver. */
export async function completeTikTokConnection(
  deps: TikTokOAuthDeps,
  input: TikTokCallbackInput,
): Promise<{ result: TikTokResult; returnTo: string | undefined; accountId?: string; advertiserIds?: string[] }> {
  const log = deps.logger ?? getLogger();
  const ahora = (deps.now ?? (() => new Date()))();
  const contexto = { workspaceId: input.workspaceId, userId: input.userId };
  if (!deps.config) return { result: "no_configurado", returnTo: undefined };
  if (!input.state) {
    log.warn({ evento: "oauth.tiktok.state_rechazado", causa: "ausente", ...contexto }, "Vuelta de TikTok sin state");
    return { result: "error", returnTo: undefined };
  }
  const data = deps.getData(input.workspaceId);
  const consumido = await data.oauthStates.consume({ stateHash: hashState(input.state), userId: input.userId, now: ahora });
  if (!consumido.ok) {
    log.warn({ evento: "oauth.tiktok.state_rechazado", causa: consumido.reason, ...contexto }, "State de OAuth rechazado");
    return { result: "error", returnTo: undefined };
  }
  const returnTo = consumido.returnTo;
  if (input.error) {
    log.warn({ evento: "oauth.tiktok.no_concedido", error: input.error.slice(0, 80), ...contexto }, "TikTok no concedió el acceso");
    return { result: "denegada", returnTo };
  }
  if (!input.authCode) {
    log.warn({ evento: "oauth.tiktok.sin_codigo", ...contexto }, "Vuelta de TikTok sin auth_code");
    return { result: "error", returnTo };
  }

  try {
    const pedir = createGuardedRequester({ db: deps.db, module: "campanas", transport: withReadAllowlist(deps.transport) });
    const respuesta = await pedir(
      { workspaceId: input.workspaceId },
      {
        url: TIKTOK_TOKEN_URL,
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ app_id: deps.config.appId, secret: deps.config.appSecret, auth_code: input.authCode }),
      },
    ).catch((error: unknown) => {
      throw sinSecretos(error, [deps.config?.appSecret ?? ""]);
    });
    const fallo = classifyAdsResponse("tiktok_ads", respuesta.status, respuesta.body);
    if (fallo) {
      log.warn({ evento: "oauth.tiktok.intercambio_fallido", estado: respuesta.status, causa: fallo.name, ...contexto }, "TikTok rechazó el intercambio del código");
      return { result: fallo instanceof AuthExpiredError ? "token_rechazado" : "error", returnTo };
    }
    const analizada = respuestaToken.safeParse(parseJson(respuesta.body));
    if (!analizada.success) {
      log.warn({ evento: "oauth.tiktok.respuesta_ilegible", estado: respuesta.status, ...contexto }, "TikTok devolvió una respuesta que no se puede leer");
      return { result: "error", returnTo };
    }
    const { access_token: token, advertiser_ids, scope } = analizada.data.data;
    const anunciantes = advertiser_ids.map(String);
    if (anunciantes.length === 0) return { result: "sin_anunciantes", returnTo };

    const etiqueta = "TikTok Ads";
    const credentials = JSON.stringify({ access_token: token });
    const alcances = scope.map(String);
    // TikTok no da un identificador de usuario: la conexión se identifica por su primer anunciante, y la previa es
    // la que ya tenga como identificador alguno de los anunciantes concedidos. La etiqueta no sirve: no es única.
    let previa;
    for (const anunciante of anunciantes) {
      previa = await data.providerAccounts.findByExternalId("tiktok", anunciante);
      if (previa) break;
    }
    let accountId: string;
    if (previa) {
      // El token de la API de marketing no caduca ni se refresca: no hay fecha de caducidad que guardar.
      await data.providerAccounts.reconnect(previa.id, { credentials, scopesGranted: alcances, tokenExpiresAt: null });
      accountId = previa.id;
    } else {
      accountId = (await data.providerAccounts.create({ provider: "tiktok", label: etiqueta, scopesGranted: alcances, createdBy: input.userId, credentials, externalId: [...anunciantes].sort()[0]! })).id;
    }
    log.info({ evento: "oauth.tiktok.conectada", accountId, anunciantes: anunciantes.length, ...contexto }, "TikTok Ads conectado");
    return { result: "conectada", returnTo, accountId, advertiserIds: anunciantes };
  } catch (error) {
    if (error instanceof ModuleDisabledError) return { result: "modulo_apagado", returnTo };
    log.error({ evento: "oauth.tiktok.callback_fallido", err: error instanceof Error ? { name: error.name } : undefined, ...contexto }, "Fallo al completar la conexión con TikTok");
    return { result: "error", returnTo };
  }
}

/** Desconexión local: la cuenta queda `revocada` sin credenciales y se conservan los datos. No llama a TikTok. */
export async function revokeTikTokAccount(deps: TikTokOAuthDeps, input: { workspaceId: string; accountId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const cuenta = await data.providerAccounts.get(input.accountId);
  if (!cuenta || cuenta.provider !== "tiktok") throw new ProviderAccountNotFoundError();
  await data.providerAccounts.markRevoked(input.accountId);
}
