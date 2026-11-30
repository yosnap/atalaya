import type { Logger } from "pino";
import { getLogger } from "../logger";
import { ApiError, errorBody, toApiError } from "./api-error";
import { securityHeaders } from "./transport-guard";
import type { TransportConfig } from "./request-context";

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

/** Contexto que se anota en el log de cada error. Sin secretos ni datos personales. */
export interface ErrorLogContext {
  ruta: string;
  requestId: string;
  ip?: string;
  espacio?: string;
  claveId?: string;
  [extra: string]: unknown;
}

/**
 * Convierte cualquier fallo en la respuesta de error única y lo registra con su contexto.
 * Los fallos esperados (validación, 404, 409...) se registran como aviso; los inesperados,
 * como error con el detalle técnico, y el cliente solo recibe un mensaje genérico con el
 * identificador de la petición para localizarlo en el log.
 */
export function errorResponse(
  error: unknown,
  contexto: ErrorLogContext,
  config: Pick<TransportConfig, "production">,
  logger: Logger = getLogger(),
): Response {
  const conocido = toApiError(error);
  const final =
    conocido ??
    new ApiError(500, "error_interno", "Ha ocurrido un error interno. Indica este identificador al soporte para localizarlo.");
  if (conocido) {
    // Los de transporte, límites y claves ya se registraron donde se decidieron.
    if (!conocido.options.logged) {
      logger.warn({ evento: "api.error", estado: conocido.status, codigo: conocido.code, ...contexto }, conocido.message);
    }
  } else {
    logger.error({ evento: "api.error", estado: 500, err: error, ...contexto }, "Error interno no controlado");
  }
  return jsonResponse(final.status, errorBody(final, contexto.requestId), {
    ...securityHeaders(config),
    "x-request-id": contexto.requestId,
    ...final.options.headers,
  });
}
