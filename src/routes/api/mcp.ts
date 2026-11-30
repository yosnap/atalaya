import { createFileRoute } from "@tanstack/react-router";
import { handleMcpRequest } from "@/server/mcp/handler";
import { getMcpDeps } from "@/server/mcp/runtime";

const atender = ({ request }: { request: Request }) => handleMcpRequest(request, getMcpDeps());

/**
 * Servidor MCP por HTTP (`/api/mcp`), en el mismo servicio que la web y la API. Se declaran todos
 * los métodos para que lo no admitido reciba el mismo formato de error y quede registrado.
 */
export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      GET: atender,
      POST: atender,
      PUT: atender,
      PATCH: atender,
      DELETE: atender,
      OPTIONS: atender,
    },
  },
});
