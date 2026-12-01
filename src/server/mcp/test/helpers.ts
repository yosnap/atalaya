import type { TransportConfig } from "../../http/request-context";
import type { ConnectorRequest, ConnectorTransport } from "../../connectors/connector";
import { buildApiDeps, SECURE_ORIGIN, uniqueIp } from "../../api/test/helpers";
import { handleMcpRequest, MCP_PATH, type McpDeps } from "../handler";

export { seedSpace, uniqueIp } from "../../api/test/helpers";

/**
 * Dependencias del MCP con un transporte que anota cada petición saliente: las pruebas cuentan
 * con él cuántas veces se sale a la red. Responde como lo haría una web real.
 */
export function buildMcpDeps(cambios: Partial<Omit<McpDeps, "config" | "transport">> & { config?: Partial<TransportConfig> } = {}) {
  const salidas: ConnectorRequest[] = [];
  const transport: ConnectorTransport = async (peticion) => {
    salidas.push(peticion);
    return { status: 200, headers: { "content-type": "text/html" }, body: "<html><head><title>  Portada de prueba </title></head></html>" };
  };
  const base = buildApiDeps(cambios);
  const deps: McpDeps = { ...base.deps, transport };
  return { deps, clock: base.clock, lines: base.lines, salidas };
}

interface McpRequestOptions {
  key?: string;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  secure?: boolean;
}

/** Petición JSON-RPC al MCP como la enviaría un cliente de transporte HTTP sin sesión. */
export function mcpRequest(mensaje: unknown, opciones: McpRequestOptions = {}): Request {
  const cabeceras: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...opciones.headers,
  };
  if (opciones.key) cabeceras.authorization = `Bearer ${opciones.key}`;
  const base = opciones.secure === false ? "http://localhost:3060" : SECURE_ORIGIN;
  const metodo = opciones.method ?? "POST";
  return new Request(`${base}${opciones.path ?? MCP_PATH}`, {
    method: metodo,
    headers: cabeceras,
    body: metodo === "GET" || metodo === "OPTIONS" ? undefined : JSON.stringify(mensaje),
  });
}

export const callMcp = (deps: McpDeps, peticion: Request, peer: string = uniqueIp()): Promise<Response> =>
  handleMcpRequest(peticion, deps, peer);

let contador = 0;
export const initializeMessage = () => ({
  jsonrpc: "2.0",
  id: ++contador,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "prueba", version: "1.0.0" } },
});
export const listToolsMessage = () => ({ jsonrpc: "2.0", id: ++contador, method: "tools/list", params: {} });
export const callToolMessage = (name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: "2.0",
  id: ++contador,
  method: "tools/call",
  params: { name, arguments: args },
});

// Las respuestas JSON-RPC se inspeccionan campo a campo en las pruebas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function rpc(respuesta: Response): Promise<any> {
  const texto = await respuesta.text();
  // Los clientes de la especificación anterior reciben el mensaje como un evento SSE.
  if (!(respuesta.headers.get("content-type") ?? "").includes("text/event-stream")) return JSON.parse(texto);
  const datos = texto.split("\n").filter((linea) => linea.startsWith("data:")).map((linea) => linea.slice(5).trim());
  return JSON.parse(datos[datos.length - 1] ?? "null");
}
