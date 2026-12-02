import type { Logger } from "pino";
import { z } from "zod";
import { createAdsRequester } from "../connectors/ads/ads-requester";
import { META_GRAPH_API_VERSION, META_GRAPH_HOST } from "../connectors/ads/constants";
import { ModuleDisabledError, type ConnectorTransport } from "../connectors/connector";
import { AuthExpiredError } from "../connectors/source-reader";
import { ProviderAccountNotFoundError } from "../db/errors";
import type { Database, WorkspaceData } from "../db";
import { getLogger } from "../logger";
import { META_REQUIRED_SCOPE, META_SYSTEM_USER_TYPE, type MetaResult } from "./meta-config";

export interface MetaOAuthDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  /** `META_APP_ID` y `META_APP_SECRET`; sin ellos Meta Ads está desactivado. */
  app: { appId: string; appSecret: string } | undefined;
  transport: ConnectorTransport;
  logger?: Logger;
}

const debugToken = z.object({
  data: z.object({
    app_id: z.string().optional(),
    type: z.string().optional(),
    is_valid: z.boolean().optional(),
    expires_at: z.number().optional(),
    scopes: z.array(z.string()).optional(),
    user_id: z.string().optional(),
  }),
});

/**
 * Valida con `debug_token` un token de usuario del sistema: de la app configurada, vigente, sin caducidad
 * y con `ads_read`. Lo guarda cifrado en una cuenta `meta` y no lo devuelve ni lo registra.
 */
export async function connectMetaSystemUser(
  deps: MetaOAuthDeps,
  input: { userId: string; workspaceId: string; token: string; label?: string },
): Promise<{ result: MetaResult; accountId?: string; alcanceExcesivo?: true }> {
  const log = deps.logger ?? getLogger();
  const contexto = { workspaceId: input.workspaceId, userId: input.userId };
  if (!deps.app) return { result: "no_configurado" };
  const token = input.token.trim();
  if (token === "") return { result: "token_invalido" };

  const pedir = createAdsRequester({ transport: deps.transport, db: deps.db });
  let cuerpo: unknown;
  try {
    const url = new URL(`https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/debug_token`);
    url.searchParams.set("input_token", token);
    cuerpo = await pedir({ workspaceId: input.workspaceId }, { platform: "meta_ads", accessToken: token, appSecret: deps.app.appSecret }, { url: url.toString() });
  } catch (error) {
    if (error instanceof ModuleDisabledError) return { result: "modulo_apagado" };
    if (error instanceof AuthExpiredError) return { result: "token_caducado" };
    log.warn({ evento: "oauth.meta.validacion_fallida", err: error instanceof Error ? { name: error.name } : undefined, ...contexto }, "Meta no validó el token");
    return { result: "error" };
  }

  const analizado = debugToken.safeParse(cuerpo);
  if (!analizado.success) return { result: "token_invalido" };
  const datos = analizado.data.data;
  if (datos.is_valid !== true) return { result: "token_caducado" };
  if (datos.app_id !== deps.app.appId) return { result: "app_distinta" };
  if (datos.type !== META_SYSTEM_USER_TYPE || (datos.expires_at ?? 0) !== 0) return { result: "no_es_usuario_del_sistema" };
  const alcances = datos.scopes ?? [];
  if (!alcances.includes(META_REQUIRED_SCOPE)) return { result: "sin_ads_read" };
  // Mínimo privilegio: Atalaya solo lee. Se avisa en el registro, pero el token se acepta.
  const excesivo = alcances.includes("ads_management");
  if (excesivo) log.warn({ evento: "oauth.meta.alcance_excesivo", workspaceId: input.workspaceId, alcance: "ads_management" }, "El token de Meta tiene ads_management; Atalaya solo necesita ads_read");

  const data = deps.getData(input.workspaceId);
  const etiqueta = (input.label?.trim() || `Meta Ads (usuario ${datos.user_id ?? "del sistema"})`).slice(0, 120);
  const credentials = JSON.stringify({ access_token: token });
  // El usuario del sistema es la identidad de la conexión: la etiqueta la edita el usuario y puede repetirse.
  const externalId = datos.user_id ? String(datos.user_id) : undefined;
  const previa = externalId ? await data.providerAccounts.findByExternalId("meta", externalId) : undefined;
  let accountId: string;
  if (previa) {
    await data.providerAccounts.reconnect(previa.id, { credentials, scopesGranted: alcances, tokenExpiresAt: null });
    accountId = previa.id;
  } else {
    const creada = await data.providerAccounts.create({ provider: "meta", label: etiqueta, scopesGranted: alcances, createdBy: input.userId, credentials, ...(externalId ? { externalId } : {}) });
    accountId = creada.id;
  }
  log.info({ evento: "oauth.meta.conectada", accountId, ...contexto }, "Meta Ads conectado con un usuario del sistema");
  return { result: "conectada", accountId, ...(excesivo ? { alcanceExcesivo: true as const } : {}) };
}

/** Desconexión local: la cuenta queda `revocada` sin credenciales y se conservan los datos. No llama a Meta. */
export async function revokeMetaAccount(deps: MetaOAuthDeps, input: { workspaceId: string; accountId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const cuenta = await data.providerAccounts.get(input.accountId);
  if (!cuenta || cuenta.provider !== "meta") throw new ProviderAccountNotFoundError();
  await data.providerAccounts.markRevoked(input.accountId);
}
