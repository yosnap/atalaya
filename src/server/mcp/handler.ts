import { randomUUID } from "node:crypto";
import { createMcpHandler, McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import type { Logger } from "pino";
import pkg from "../../../package.json";
import { authenticateApiKey, requireScope, type ApiKeyGrant } from "../auth/api-key-auth";
import { ModuleDisabledError, type ConnectorTransport } from "../connectors/connector";
import { MODULES, type ModuleName } from "../db";
import type { ApiDeps } from "../api/handler";
import { ApiError } from "../http/api-error";
import { API_ANONYMOUS_LIMITS, API_KEY_LIMITS } from "../http/rate-limiter";
import { resolveRequestContext } from "../http/request-context";
import { errorResponse, type ErrorLogContext } from "../http/responses";
import { guardTransport, readLimitedBody, securityHeaders } from "../http/transport-guard";
import { getLogger } from "../logger";
import { findTool, MCP_TOOLS, ToolFailure, type McpTool } from "./tools";

export const MCP_PATH = "/api/mcp";

export interface McpDeps extends ApiDeps {
  /** Transporte de los conectores. */
  transport: ConnectorTransport;
  /** Herramientas a servir; por defecto el registro. Solo lo cambian las pruebas. */
  tools?: readonly McpTool[];
}

const textResult = (value: unknown, isError = false): CallToolResult => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
  ...(typeof value === "string" ? {} : { structuredContent: value as Record<string, unknown> }),
  ...(isError ? { isError: true } : {}),
});

/** Servidor MCP de una sola petición: solo registra las herramientas cuyo módulo está activo. */
function buildServer(grant: ApiKeyGrant, activos: ReadonlySet<ModuleName>, deps: McpDeps, logger: Logger, requestId: string): McpServer {
  const server = new McpServer({ name: "atalaya", version: pkg.version });
  const data = deps.getData(grant.workspaceId);
  for (const herramienta of deps.tools ?? MCP_TOOLS) {
    if (herramienta.module && !activos.has(herramienta.module)) continue;
    server.registerTool(
      herramienta.name,
      { title: herramienta.title, description: herramienta.description, inputSchema: herramienta.input },
      async (args: unknown) => {
        const contexto = { evento: "mcp.herramienta", herramienta: herramienta.name, claveId: grant.keyId, espacio: grant.workspaceId, requestId };
        try {
          const resultado = await herramienta.run(args as never, { grant, data, db: deps.db, transport: deps.transport });
          logger.info(contexto, "Herramienta MCP ejecutada");
          return textResult(resultado);
        } catch (error) {
          if (error instanceof ToolFailure) {
            logger.warn({ ...contexto, causa: error.message }, "Herramienta MCP con fallo esperado");
            return textResult(error.message, true);
          }
          if (error instanceof ModuleDisabledError) {
            logger.warn({ ...contexto, causa: "modulo-apagado" }, "Herramienta MCP rechazada: módulo apagado en la web");
            return textResult("El módulo de esta herramienta está apagado en la web indicada.", true);
          }
          logger.error({ ...contexto, err: error }, "Error interno en una herramienta MCP");
          return textResult(`Ha ocurrido un error interno. Identificador de la petición: ${requestId}.`, true);
        }
      },
    );
  }
  return server;
}

/** Mensajes JSON-RPC de un cuerpo (uno solo o un lote). */
function rpcMessages(cuerpo: unknown): { method?: unknown; params?: { name?: unknown } }[] {
  const lista = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
  return lista.filter((m): m is { method?: unknown; params?: { name?: unknown } } => typeof m === "object" && m !== null);
}

/**
 * Despachador del MCP por HTTP (`/api/mcp`), sin sesión: cada petición lleva su clave. Mismo orden
 * que la API: transporte → clave → límites → alcance de la herramienta → SDK. Una herramienta de un
 * módulo apagado no está registrada, así que `tools/list` no la muestra y llamarla da "herramienta
 * desconocida" sin llegar a ejecutar nada.
 */
export async function handleMcpRequest(request: Request, deps: McpDeps, peerOverride?: string | null): Promise<Response> {
  const logger = deps.logger ?? getLogger();
  const requestId = randomUUID();
  const url = new URL(request.url);
  const transporte = resolveRequestContext(request, deps.config, peerOverride);
  const contexto: ErrorLogContext = { ruta: `${request.method} ${url.pathname}`, requestId, ip: transporte.ip };

  try {
    guardTransport({ request, context: transporte, config: deps.config, scope: "mcp", route: contexto.ruta, logger });

    // La clave solo se lee de la cabecera Authorization: nunca de la URL.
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

    if (url.pathname !== MCP_PATH) throw new ApiError(404, "ruta_no_encontrada", "Esta ruta no existe.");
    if (request.method !== "POST") {
      throw new ApiError(405, "metodo_no_permitido", `El MCP solo admite POST, no ${request.method}.`, { headers: { allow: "POST" } });
    }
    if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) {
      throw new ApiError(415, "tipo_no_soportado", "El cuerpo debe enviarse como JSON con la cabecera Content-Type: application/json.");
    }

    const bytes = await readLimitedBody(request, deps.config.maxBodyBytes);
    let mensajes: ReturnType<typeof rpcMessages>;
    try {
      mensajes = rpcMessages(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      throw new ApiError(400, "json_invalido", "El cuerpo no es un JSON válido.");
    }

    const herramientas = deps.tools ?? MCP_TOOLS;
    const data = deps.getData(grant.workspaceId);
    const activos = new Set<ModuleName>();
    await Promise.all(
      MODULES.map(async (modulo) => {
        if (await data.modules.isActive(modulo)) activos.add(modulo);
      }),
    );

    // El alcance se exige antes de ejecutar. Una herramienta inexistente o de un módulo apagado
    // no se distingue de una desconocida: la rechaza el SDK sin que se ejecute nada.
    for (const mensaje of mensajes) {
      if (mensaje.method !== "tools/call" || typeof mensaje.params?.name !== "string") continue;
      const herramienta = findTool(mensaje.params.name, herramientas);
      if (!herramienta || (herramienta.module && !activos.has(herramienta.module))) continue;
      const alcance = requireScope(grant, herramienta.scope, `tools/call ${herramienta.name}`, logger);
      if (!alcance.ok) throw new ApiError(alcance.status, "alcance_insuficiente", alcance.message, { logged: true });
    }

    const manejador = createMcpHandler(() => buildServer(grant, activos, deps, logger, requestId), {
      legacy: "stateless",
      responseMode: "json",
    });
    const reenviada = new Request(request.url, { method: "POST", headers: request.headers, body: bytes });
    const respuesta = await manejador.fetch(reenviada);
    const cabeceras = new Headers(respuesta.headers);
    for (const [nombre, valor] of Object.entries({ ...securityHeaders(deps.config), "x-request-id": requestId })) cabeceras.set(nombre, valor);
    return new Response(respuesta.body, { status: respuesta.status, headers: cabeceras });
  } catch (error) {
    return errorResponse(error, contexto, deps.config, logger);
  }
}
