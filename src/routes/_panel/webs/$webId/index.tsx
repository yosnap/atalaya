import { createFileRoute, redirect } from "@tanstack/react-router";
import { busquedaDescripcionGeneral } from "@/shared/descripcion-general";

/**
 * La raíz de una web ya no tiene contenido propio: lleva a la descripción general (que conserva el control de permisos del
 * colaborador) y mantiene `fuente` y `rastreo` de los enlaces y favoritos antiguos.
 */
export const Route = createFileRoute("/_panel/webs/$webId/")({
  validateSearch: busquedaDescripcionGeneral,
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/webs/$webId/descripcion-general", params: { webId: params.webId }, search: { fuente: search.fuente, rastreo: search.rastreo }, replace: true });
  },
});
