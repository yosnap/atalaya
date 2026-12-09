import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { InvestigacionSeo } from "@/components/seo/investigacion";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoInvestigacionQuery } from "@/lib/queries";
import { busquedaInvestigacionSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/investigacion")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaInvestigacionSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Investigación · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoInvestigacionQuery(webId, busqueda));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando investigación de palabras clave"
      error="No se ha podido cargar la investigación"
      hijos={(datos) => (
        <InvestigacionSeo
          siteId={webId}
          datos={datos}
          onBuscar={(cambio) => void navegar({ search: { ...busqueda, ...cambio }, replace: true })}
        />
      )}
    />
  );
}