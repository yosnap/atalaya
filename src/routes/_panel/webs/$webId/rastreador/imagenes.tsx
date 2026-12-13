import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PantallaDestinos } from "@/components/rastreador/pantalla-destinos";
import { busquedaImagenesSchema } from "@/shared/rastreador-destinos";

export const Route = createFileRoute("/_panel/webs/$webId/rastreador/imagenes")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaImagenesSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Imágenes · Rastreador · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Imágenes del rastreo</h2>
      <PantallaDestinos siteId={webId} tipo="imagenes" busqueda={busqueda} onBusqueda={(cambio) => void navegar({ search: (previa) => ({ ...previa, ...cambio }) as typeof previa })} />
    </div>
  );
}
