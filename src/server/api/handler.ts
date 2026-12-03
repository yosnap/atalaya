import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { authenticateApiKey, requireScope } from "../auth/api-key-auth";
import type { ConnectorTransport } from "../connectors/connector";
import type { Database, WorkspaceData } from "../db";
import { ApiError } from "../http/api-error";
import { API_ANONYMOUS_LIMITS, API_KEY_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { resolveRequestContext, type TransportConfig } from "../http/request-context";
import { errorResponse, jsonResponse, type ErrorLogContext } from "../http/responses";
import { guardTransport, securityHeaders } from "../http/transport-guard";
import { getLogger } from "../logger";
import { matchRoute, routeId, type ApiRoute } from "./routes";

const sinTransporte: ConnectorTransport = async () => {
  throw new Error("No hay transporte de conectores configurado.");
};

export interface ApiDeps {
  db: Database;
  config: TransportConfig;
  limiter: RateLimiter;
  /** Acceso a los datos de un espacio. */
  getData: (workspaceId: string) => WorkspaceData;
  logger?: Logger;
  now?: () => Date;
  /** Transporte de los conectores (CRMDev); sin él, las rutas que salen a una plataforma fallan sin hacer ninguna petición. */
  transport?: ConnectorTransport;
  /** Rutas a servir; por defecto el registro de la API. Solo lo cambian las pruebas. */
  routes?: readonly ApiRoute[];
}

/**
 * Despachador único de `/api/v1`. Orden fijo: transporte (HTTPS, CORS, Origin, tamaño) →
 * clave → límites → ruta del registro → alcance → manejador. Se autentica antes de buscar la
 * ruta para no revelar qué rutas existen a quien no tiene clave y para que los fallos de clave
 * cuenten contra la IP. Cualquier fallo sale con el formato de error único y queda en el log.
 */
export async function handleApiRequest(request: Request, deps: ApiDeps, peerOverride?: string | null): Promise<Response> {
  const logger = deps.logger ?? getLogger();
  const requestId = randomUUID();
  const url = new URL(request.url);
  const transporte = resolveRequestContext(request, deps.config, peerOverride);
  const contexto: ErrorLogContext = { ruta: `${request.method} ${url.pathname}`, requestId, ip: transporte.ip };

  try {
    guardTransport({ request, context: transporte, config: deps.config, scope: "api", route: contexto.ruta, logger });

    const grant = await authenticateApiKey(
      { headers: request.headers, route: contexto.ruta, ip: transporte.ip },
      { db: deps.db, logger, now: deps.now },
    );
    if (!grant.ok) {
      const exceso = await deps.limiter.consume(`api:ip:${transporte.ip}`, API_ANONYMOUS_LIMITS);
      if (!exceso.ok) throw deps.limiter.exceeded(exceso, { ruta: contexto.ruta, ip: transporte.ip, causa: "ip-sin-clave-valida" });
      throw new ApiError(grant.status, "clave_invalida", grant.message, {
        headers: { "www-authenticate": 'Bearer realm="atalaya"' },
        logged: true,
      });
    }
    contexto.espacio = grant.workspaceId;
    contexto.claveId = grant.keyId;

    const porClave = await deps.limiter.consume(`api:key:${grant.keyId}`, API_KEY_LIMITS);
    if (!porClave.ok) {
      throw deps.limiter.exceeded(porClave, { ruta: contexto.ruta, claveId: grant.keyId, espacio: grant.workspaceId, ip: transporte.ip });
    }

    const encontrada = matchRoute(request.method, url.pathname, deps.routes);
    if (encontrada.kind === "not-found") {
      throw new ApiError(404, "ruta_no_encontrada", "Esta ruta no existe en la API.");
    }
    if (encontrada.kind === "method-not-allowed") {
      throw new ApiError(405, "metodo_no_permitido", `Esta ruta no admite ${request.method}. Métodos admitidos: ${encontrada.allowed.join(", ")}.`, {
        headers: { allow: encontrada.allowed.join(", ") },
      });
    }
    const { route, params } = encontrada;
    contexto.ruta = routeId(route);

    const alcance = requireScope(grant, route.scope, contexto.ruta, logger);
    if (!alcance.ok) throw new ApiError(alcance.status, "alcance_insuficiente", alcance.message, { logged: true });

    const resultado = await route.handler({
      request,
      url,
      params,
      grant,
      data: deps.getData(grant.workspaceId),
      db: deps.db,
      crmdev: { db: deps.db, getData: deps.getData, transport: deps.transport ?? sinTransporte, logger },
      maxBodyBytes: deps.config.maxBodyBytes,
    });
    return jsonResponse(resultado.status, resultado.body, { ...securityHeaders(deps.config), "x-request-id": requestId });
  } catch (error) {
    return errorResponse(error, contexto, deps.config, logger);
  }
}
