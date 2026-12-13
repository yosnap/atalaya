import { createFileRoute, redirect } from "@tanstack/react-router";

/** Ruta antigua: se conserva para los enlaces guardados y redirige a la neutra. */
export const Route = createFileRoute("/_panel/integraciones/dataforseo")({
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/integraciones/datos-seo", search: search as never, statusCode: 308 });
  },
});
