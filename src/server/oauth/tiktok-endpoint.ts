import { DESTINO_POR_DEFECTO, destinoDeVolver } from "../../shared/volver";
import { OAUTH_WORKSPACE_LIMITS } from "../http/rate-limiter";
import { atender, conParametro, redirigir, type GoogleEndpointDeps } from "./google-endpoint";
import { completeTikTokConnection, startTikTokConnection, type TikTokOAuthDeps } from "./tiktok";

export interface TikTokEndpointDeps extends Omit<GoogleEndpointDeps, "oauth"> {
  oauth: TikTokOAuthDeps;
}

/** `GET /api/conexiones/tiktok/iniciar?volver=...`: redirige a TikTok con `state`. */
export function handleTikTokStart(request: Request, deps: TikTokEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/tiktok/iniciar", async ({ url, sesion, requestId, ip }) => {
    const returnTo = destinoDeVolver(url.searchParams.get("volver"));
    const limite = await deps.limiter.consume(`oauth:ws:${sesion.workspaceId}`, OAUTH_WORKSPACE_LIMITS);
    if (!limite.ok) throw deps.limiter.exceeded(limite, { ruta: "GET /api/conexiones/tiktok/iniciar", ip, causa: "oauth-espacio", espacio: sesion.workspaceId });
    const inicio = await startTikTokConnection(deps.oauth, { userId: sesion.userId, workspaceId: sesion.workspaceId, returnTo });
    return redirigir(inicio.ok ? inicio.url : conParametro(returnTo, "tiktok", inicio.result), deps.config, requestId);
  });
}

/** `GET /api/conexiones/tiktok/callback`: valida el `state`, intercambia el `auth_code` y guarda la cuenta. */
export function handleTikTokCallback(request: Request, deps: TikTokEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/tiktok/callback", async ({ url, sesion, requestId }) => {
    const { result, returnTo } = await completeTikTokConnection(deps.oauth, {
      userId: sesion.userId,
      workspaceId: sesion.workspaceId,
      state: url.searchParams.get("state"),
      authCode: url.searchParams.get("auth_code") ?? url.searchParams.get("code"),
      error: url.searchParams.get("error"),
    });
    return redirigir(conParametro(returnTo ?? DESTINO_POR_DEFECTO, "tiktok", result), deps.config, requestId);
  });
}
