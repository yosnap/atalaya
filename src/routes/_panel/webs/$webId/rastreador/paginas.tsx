import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PantallaPaginas } from "@/components/rastreador/pantalla-paginas";
import { busquedaRastreadorSchema } from "@/shared/rastreador-busqueda";

export const Route = createFileRoute("/_panel/webs/$webId/rastreador/paginas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaRastreadorSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Páginas · Rastreador · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Páginas rastreadas</h2>
      <PantallaPaginas siteId={webId} busqueda={busqueda} onBusqueda={(cambio) => void navegar({ search: (previa) => ({ ...previa, ...cambio }) })} />
    </div>
  );
}
