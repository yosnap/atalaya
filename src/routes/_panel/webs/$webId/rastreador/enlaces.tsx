import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PantallaDestinos } from "@/components/rastreador/pantalla-destinos";
import { busquedaEnlacesSchema } from "@/shared/rastreador-destinos";

export const Route = createFileRoute("/_panel/webs/$webId/rastreador/enlaces")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaEnlacesSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Enlaces · Rastreador · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Enlaces del rastreo</h2>
      <PantallaDestinos siteId={webId} tipo="enlaces" busqueda={busqueda} onBusqueda={(cambio) => void navegar({ search: (previa) => ({ ...previa, ...cambio }) as typeof previa })} />
    </div>
  );
}
