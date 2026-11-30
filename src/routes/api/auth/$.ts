import { createFileRoute } from "@tanstack/react-router";
import { getAuth } from "@/server/auth";

/** Todas las rutas de Better Auth (`/api/auth/*`): acceso, alta, sesión, Google y cierre de sesión. */
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => getAuth().handler(request),
      POST: ({ request }) => getAuth().handler(request),
    },
  },
});
