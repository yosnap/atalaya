import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Indexacion } from "@/components/seo/indexacion";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoIndexacionQuery } from "@/lib/queries";
import { busquedaIndexacionSchema } from "@/shared/indexacion-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/indexacion")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaIndexacionSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Indexación · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoIndexacionQuery(webId));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando el estado de indexación"
      error="No se ha podido cargar el estado de indexación"
      hijos={(datos) => <Indexacion siteId={webId} datos={datos} busqueda={busqueda} onCambiar={(cambios) => void navegar({ search: (previa) => ({ ...previa, ...cambios }), replace: true })} />}
    />
  );
}
