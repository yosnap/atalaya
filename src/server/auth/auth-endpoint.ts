import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { AUTH_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { resolveRequestContext, type TransportConfig } from "../http/request-context";
import { ApiError } from "../http/api-error";
import { errorResponse } from "../http/responses";
import { guardTransport, readLimitedBody, securityHeaders } from "../http/transport-guard";
import { getLogger } from "../logger";

export interface AuthEndpointDeps {
  config: TransportConfig;
  limiter: RateLimiter;
  /** Manejador de Better Auth. */
  handler: (request: Request) => Promise<Response>;
  logger?: Logger;
}

const PREFIJO_AUTH = "/api/auth";
/** Rutas que abren sesión o crean usuarios: llevan el límite estricto por IP. */
const RUTAS_LIMITADAS = ["/sign-in", "/sign-up", "/callback/"];

/**
 * Ruta canónica de Better Auth: sin barras repetidas, sin barra final, sin codificación por
 * porcentaje, sin barras invertidas, sin segmentos `.` o `..` y sin mayúsculas. Better Auth
 * normaliza por su cuenta lo que recibe, así que una variante no canónica podría llegar a un
 * manejador de acceso sin coincidir con el prefijo limitado; se rechaza antes con 404.
 */
export const isCanonicalAuthPath = (pathname: string): boolean => {
  if (pathname !== PREFIJO_AUTH && !pathname.startsWith(`${PREFIJO_AUTH}/`)) return false;
  if (/[%\\]|\/\/|[A-Z]/.test(pathname)) return false;
  if (pathname.length > 1 && pathname.endsWith("/")) return false;
  return !pathname.split("/").some((segmento) => segmento === "." || segmento === "..");
};

/** Rutas de alta de Better Auth: por HTTP no se crea ningún usuario; el primero lo crea `auth:create-admin`. */
export const isSignUpPath = (pathname: string): boolean => pathname.startsWith(`${PREFIJO_AUTH}/sign-up/`);

/** Rutas de Better Auth que aceptan un `idToken` directo en el cuerpo, además de la redirección a Google. */
export const isSocialEntryPath = (pathname: string): boolean => pathname === `${PREFIJO_AUTH}/sign-in/social` || pathname === `${PREFIJO_AUTH}/link-social`;

/** Indica si el cuerpo JSON trae `idToken`. Lee una copia: la petición original llega intacta a la librería. Un cuerpo no JSON no es un error aquí. */
async function bodyHasIdToken(request: Request): Promise<boolean> {
  try {
    const cuerpo: unknown = JSON.parse(await request.clone().text());
    return typeof cuerpo === "object" && cuerpo !== null && !Array.isArray(cuerpo) && "idToken" in cuerpo;
  } catch {
    return false;
  }
}

export const isLimitedAuthPath = (pathname: string): boolean => {
  const relativa = pathname.startsWith(PREFIJO_AUTH) ? pathname.slice(PREFIJO_AUTH.length) : pathname;
  return RUTAS_LIMITADAS.some((ruta) => relativa.startsWith(ruta));
};

/**
 * Envoltorio de las rutas de Better Auth: aplica la misma política de transporte que la API
 * (HTTPS, CORS, Origin, tamaño de cuerpo) y el límite de acceso y alta por IP antes de delegar.
 */
export async function handleAuthRequest(request: Request, deps: AuthEndpointDeps, peerOverride?: string | null): Promise<Response> {
  const logger = deps.logger ?? getLogger();
  const requestId = randomUUID();
  const url = new URL(request.url);
  const transporte = resolveRequestContext(request, deps.config, peerOverride);
  const contexto = { ruta: `${request.method} ${url.pathname}`, requestId, ip: transporte.ip };

  try {
    guardTransport({ request, context: transporte, config: deps.config, scope: "auth", route: contexto.ruta, logger });

    if (!isCanonicalAuthPath(url.pathname)) {
      throw new ApiError(404, "no_encontrado", "La ruta no existe.");
    }

    let entrante = request;
    if (request.body && !request.headers.has("content-length")) {
      const bytes = await readLimitedBody(request, deps.config.maxBodyBytes);
      entrante = new Request(request.url, { method: request.method, headers: request.headers, body: bytes });
    }

    if (isLimitedAuthPath(url.pathname)) {
      const decision = await deps.limiter.consume(`auth:ip:${transporte.ip}`, AUTH_LIMITS);
      if (!decision.ok) throw deps.limiter.exceeded(decision, { ruta: contexto.ruta, ip: transporte.ip, causa: "acceso-o-alta" });
    }

    if (isSignUpPath(url.pathname)) {
      throw new ApiError(403, "alta_cerrada", "El alta por la web está cerrada. El primer usuario se crea en el servidor con el comando auth:create-admin.");
    }

    if (request.method === "POST" && isSocialEntryPath(url.pathname) && (await bodyHasIdToken(entrante))) {
      logger.warn({ evento: "auth.id-token-rechazado", ...contexto }, "Entrada con idToken directo rechazada");
      throw new ApiError(403, "id_token_no_permitido", "El acceso con Google solo funciona por redirección. No se admite enviar un idToken directamente.");
    }

    const respuesta = await deps.handler(entrante);
    const cabeceras = new Headers(respuesta.headers);
    for (const [nombre, valor] of Object.entries(securityHeaders(deps.config))) {
      if (nombre !== "cache-control") cabeceras.set(nombre, valor);
    }
    return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: cabeceras });
  } catch (error) {
    return errorResponse(error, contexto, deps.config, logger);
  }
}
