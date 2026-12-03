import type { Logger } from "pino";
import { getLogger } from "../logger";
import { ApiError } from "./api-error";
import type { RequestContext, TransportConfig } from "./request-context";

export type TransportScope = "api" | "mcp" | "auth" | "ui-oauth" | "informe";

const METODOS_MUTANTES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MENSAJE_HTTP =
  "La API solo se sirve por HTTPS. Si has enviado una clave por HTTP, considérala comprometida: revócala y emite otra.";

interface GuardInput {
  request: Request;
  context: RequestContext;
  config: TransportConfig;
  scope: TransportScope;
  /** Ruta lógica para el log. */
  route: string;
  logger?: Logger;
}

function rechazar(input: GuardInput, status: number, code: string, message: string, causa: string): never {
  const error = new ApiError(status, code, message, { logged: true });
  (input.logger ?? getLogger()).warn(
    {
      evento: "http.rechazo",
      ruta: input.route,
      ambito: input.scope,
      causa,
      estado: error.status,
      ip: input.context.ip,
      origen: input.request.headers.get("origin"),
    },
    "Petición rechazada por la política de transporte",
  );
  throw error;
}

/**
 * Controles de transporte comunes a `/api/v1`, `/api/auth` y el MCP, en este orden:
 * HTTPS (sin redirección), CORS denegado por defecto, validación de `Origin` y tamaño de cuerpo
 * declarado. Lanza un `ApiError` si la petición no pasa; no consulta la base de datos.
 */
export function guardTransport(input: GuardInput): void {
  const { request, context, config } = input;

  if (!context.secure && !context.loopback) {
    rechazar(input, 400, "https_requerido", MENSAJE_HTTP, "http-sin-cifrar");
  }

  // CORS denegado por defecto: no se atiende ninguna petición previa de otro origen y
  // no se emite nunca ninguna cabecera Access-Control-*.
  if (request.method === "OPTIONS") {
    rechazar(input, 403, "cors_denegado", "Este servicio no admite peticiones desde otros orígenes (CORS).", "cors");
  }

  const origen = request.headers.get("origin");
  const confiable = origen !== null && config.trustedOrigins.includes(origen);
  if (origen !== null && !confiable) {
    rechazar(input, 403, "origen_no_permitido", "El origen de la petición no está permitido.", "origen-no-permitido");
  }

  const mutante = METODOS_MUTANTES.has(request.method);
  const conCookie = request.headers.has("cookie");
  if (mutante && conCookie && !confiable) {
    rechazar(
      input,
      403,
      "origen_requerido",
      "Las operaciones con sesión necesitan una cabecera Origin permitida.",
      "mutacion-con-cookie-sin-origen",
    );
  }

  const declarado = request.headers.get("content-length");
  if (declarado !== null && Number(declarado) > config.maxBodyBytes) {
    rechazar(input, 413, "cuerpo_demasiado_grande", bodyMessage(config.maxBodyBytes), "cuerpo-demasiado-grande");
  }
}

const bodyMessage = (max: number) => `El cuerpo de la petición supera el máximo de ${max} bytes.`;

function bodyTooLarge(max: number): ApiError {
  return new ApiError(413, "cuerpo_demasiado_grande", bodyMessage(max));
}

/**
 * Lee el cuerpo respetando el tamaño máximo aunque no haya `Content-Length` (transferencia
 * por trozos): corta en cuanto se supera y no acumula más memoria.
 */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) return new Uint8Array(0);
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await lector.cancel().catch(() => undefined);
      throw bodyTooLarge(maxBytes);
    }
    trozos.push(value);
  }
  const unido = new Uint8Array(total);
  let posicion = 0;
  for (const trozo of trozos) {
    unido.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return unido;
}

/** Cabeceras de seguridad de toda respuesta: HSTS en producción. */
export function securityHeaders(config: Pick<TransportConfig, "production">): Record<string, string> {
  const cabeceras: Record<string, string> = { "x-content-type-options": "nosniff", "cache-control": "no-store" };
  if (config.production) cabeceras["strict-transport-security"] = "max-age=31536000; includeSubDomains";
  return cabeceras;
}
