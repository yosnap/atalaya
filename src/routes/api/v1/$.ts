import { createFileRoute } from "@tanstack/react-router";
import { handleApiRequest } from "@/server/api/handler";
import { getApiDeps } from "@/server/api/runtime";

const atender = ({ request }: { request: Request }) => handleApiRequest(request, getApiDeps());

/**
 * Toda la API REST (`/api/v1/*`) entra por aquí y la atiende el despachador, que solo sirve las
 * rutas del registro (`src/server/api/routes.ts`). Se declaran todos los métodos para que las
 * peticiones no admitidas reciban el mismo formato de error y queden registradas.
 */
export const Route = createFileRoute("/api/v1/$")({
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
