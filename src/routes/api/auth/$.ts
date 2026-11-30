import { createFileRoute } from "@tanstack/react-router";
import { getApiDeps } from "@/server/api/runtime";
import { getAuth } from "@/server/auth";
import { handleAuthRequest } from "@/server/auth/auth-endpoint";

const atender = ({ request }: { request: Request }) => {
  const { config, limiter } = getApiDeps();
  return handleAuthRequest(request, { config, limiter, handler: (peticion) => getAuth().handler(peticion) });
};

/**
 * Todas las rutas de Better Auth (`/api/auth/*`): acceso, alta, sesión, Google y cierre de sesión.
 * Pasan antes por la política de transporte y los límites de acceso y alta.
 */
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: { GET: atender, POST: atender, OPTIONS: atender },
  },
});
