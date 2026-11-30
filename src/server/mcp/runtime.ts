import { getApiDeps } from "../api/runtime";
import { safeFetchTransport } from "../connectors/safe-fetch";
import type { McpDeps } from "./handler";

/** Dependencias reales del MCP: las de la API más el transporte seguro de los conectores. */
export function getMcpDeps(): McpDeps {
  return { ...getApiDeps(), transport: safeFetchTransport };
}
