import { createFileRoute, redirect } from "@tanstack/react-router";

/** La raíz de una web ya no tiene contenido propio: lleva a la descripción general (que conserva el control de permisos del colaborador). */
export const Route = createFileRoute("/_panel/webs/$webId/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/webs/$webId/descripcion-general", params: { webId: params.webId }, search: { fuente: undefined, rastreo: undefined }, replace: true });
  },
});
