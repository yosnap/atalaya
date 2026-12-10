import { createFileRoute, redirect } from "@tanstack/react-router";

/** Pantalla retirada: solo redirige a la portada para favoritos y enlaces ya emitidos. Sin datos. */
export const Route = createFileRoute("/_panel/inicio")({
  beforeLoad: () => {
    throw redirect({ to: "/", search: { google: undefined }, statusCode: 308 });
  },
});
