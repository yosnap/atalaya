import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { ApiError } from "../http/api-error";
import { OAUTH_IP_LIMITS, OAUTH_WORKSPACE_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { resolveRequestContext, type TransportConfig } from "../http/request-context";
import { errorResponse } from "../http/responses";
import { guardTransport, securityHeaders } from "../http/transport-guard";
import { getLogger } from "../logger";
import { destinoDeVolver, DESTINO_POR_DEFECTO } from "../../shared/volver";
import { esGestorDeEspacio } from "../../shared/roles";
import { completeGoogleAdsConnection, completeGoogleConnection, startGoogleAdsConnection, startGoogleConnection, type GoogleOAuthDeps, type GoogleResult } from "./google";
import type { SesionResuelta } from "../ui/session";

export interface GoogleEndpointDeps {
  config: TransportConfig;
  limiter: RateLimiter;
  oauth: GoogleOAuthDeps;
  resolveSession: (headers: Headers) => Promise<SesionResuelta | undefined>;
  logger?: Logger;
}

export function redirigir(destino: string, config: TransportConfig, requestId: string): Response {
  return new Response(null, {
    status: 302,
    headers: { ...securityHeaders(config), location: destino, "cache-control": "no-store", "x-request-id": requestId },
  });
}

/** Añade `<clave>=<resultado>` a una ruta interna ya validada. */
export function conParametro(ruta: string, clave: string, resultado: string): string {
  const url = new URL(ruta, "https://atalaya.invalid");
  url.searchParams.set(clave, resultado);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Añade `google=<resultado>` a una ruta interna ya validada. */
export function conResultado(ruta: string, resultado: GoogleResult): string {
  return conParametro(ruta, "google", resultado);
}

/** Sin sesión: al acceso, conservando la ruta a la que se iba (regla de sesión caducada). */
const alAcceso = (url: URL) => `/acceder?volver=${encodeURIComponent(`${url.pathname}${url.search}`)}`;

export async function atender(
  request: Request,
  deps: Pick<GoogleEndpointDeps, "config" | "limiter" | "resolveSession" | "logger">,
  peerOverride: string | null | undefined,
  ruta: string,
  accion: (ctx: { url: URL; sesion: SesionResuelta; requestId: string; ip: string; logger: Logger }) => Promise<Response>,
): Promise<Response> {
  const logger = deps.logger ?? getLogger();
  const requestId = randomUUID();
  const url = new URL(request.url);
  const transporte = resolveRequestContext(request, deps.config, peerOverride);
  const contexto = { ruta: `${request.method} ${url.pathname}`, requestId, ip: transporte.ip };
  try {
    guardTransport({ request, context: transporte, config: deps.config, scope: "ui-oauth", route: ruta, logger });
    if (request.method !== "GET") throw new ApiError(405, "metodo_no_permitido", "Esta ruta solo admite GET.");

    const decision = await deps.limiter.consume(`oauth:ip:${transporte.ip}`, OAUTH_IP_LIMITS);
    if (!decision.ok) throw deps.limiter.exceeded(decision, { ruta: contexto.ruta, ip: transporte.ip, causa: "oauth" });

    const sesion = await deps.resolveSession(request.headers);
    if (!sesion) return redirigir(alAcceso(url), deps.config, requestId);
    if (!esGestorDeEspacio(sesion.role)) {
      logger.warn({ evento: "oauth.google.sin_permiso", ...contexto, workspaceId: sesion.workspaceId, userId: sesion.userId, rol: sesion.role }, "Conexión con Google sin permiso");
      throw new ApiError(403, "sin_permiso", "Solo el propietario y los administradores del espacio pueden conectar cuentas de Google.", { logged: true });
    }
    return await accion({ url, sesion, requestId, ip: transporte.ip, logger });
  } catch (error) {
    return errorResponse(error, contexto, deps.config, logger);
  }
}

/** `GET /api/conexiones/google/iniciar?volver=...`: redirige a Google con `state` y PKCE. */
export function handleGoogleStart(request: Request, deps: GoogleEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/google/iniciar", async ({ url, sesion, requestId, ip }) => {
    const returnTo = destinoDeVolver(url.searchParams.get("volver"));
    const limite = await deps.limiter.consume(`oauth:ws:${sesion.workspaceId}`, OAUTH_WORKSPACE_LIMITS);
    if (!limite.ok) throw deps.limiter.exceeded(limite, { ruta: "GET /api/conexiones/google/iniciar", ip, causa: "oauth-espacio", espacio: sesion.workspaceId });

    const inicio = await startGoogleConnection(deps.oauth, { userId: sesion.userId, workspaceId: sesion.workspaceId, returnTo });
    return redirigir(inicio.ok ? inicio.url : conResultado(returnTo, inicio.result), deps.config, requestId);
  });
}

/** `GET /api/conexiones/google/callback`: valida el `state`, intercambia el código y guarda la cuenta. */
export function handleGoogleCallback(request: Request, deps: GoogleEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/google/callback", async ({ url, sesion, requestId }) => {
    const { result, returnTo } = await completeGoogleConnection(deps.oauth, {
      userId: sesion.userId,
      workspaceId: sesion.workspaceId,
      state: url.searchParams.get("state"),
      code: url.searchParams.get("code"),
      error: url.searchParams.get("error"),
    });
    return redirigir(conResultado(destinoDeVolver(returnTo ?? DESTINO_POR_DEFECTO), result), deps.config, requestId);
  });
}

/** `GET /api/conexiones/google-ads/iniciar?volver=...`: consentimiento incremental de Google Ads. */
export function handleGoogleAdsStart(request: Request, deps: GoogleEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/google-ads/iniciar", async ({ url, sesion, requestId, ip }) => {
    const returnTo = destinoDeVolver(url.searchParams.get("volver"));
    const limite = await deps.limiter.consume(`oauth:ws:${sesion.workspaceId}`, OAUTH_WORKSPACE_LIMITS);
    if (!limite.ok) throw deps.limiter.exceeded(limite, { ruta: "GET /api/conexiones/google-ads/iniciar", ip, causa: "oauth-espacio", espacio: sesion.workspaceId });
    const inicio = await startGoogleAdsConnection(deps.oauth, { userId: sesion.userId, workspaceId: sesion.workspaceId, returnTo });
    return redirigir(inicio.ok ? inicio.url : conResultado(returnTo, inicio.result), deps.config, requestId);
  });
}

/** `GET /api/conexiones/google-ads/callback`: valida el `state`, intercambia el código y guarda el permiso de Ads. */
export function handleGoogleAdsCallback(request: Request, deps: GoogleEndpointDeps, peerOverride?: string | null): Promise<Response> {
  return atender(request, deps, peerOverride, "GET /api/conexiones/google-ads/callback", async ({ url, sesion, requestId }) => {
    const { result, returnTo } = await completeGoogleAdsConnection(deps.oauth, {
      userId: sesion.userId,
      workspaceId: sesion.workspaceId,
      state: url.searchParams.get("state"),
      code: url.searchParams.get("code"),
      error: url.searchParams.get("error"),
    });
    return redirigir(conResultado(destinoDeVolver(returnTo ?? DESTINO_POR_DEFECTO), result), deps.config, requestId);
  });
}
