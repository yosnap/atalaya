import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CompetidoresSeo } from "@/components/seo/competidores";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoCompetidoresQuery } from "@/lib/queries";
import { busquedaCompetidoresSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/competidores")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaCompetidoresSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Competidores · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { vista } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoCompetidoresQuery(webId));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando competidores"
      error="No se han podido cargar los competidores"
      hijos={(datos) => <CompetidoresSeo siteId={webId} datos={datos} vista={vista ?? "oportunidades"} onVista={(v) => void navegar({ search: { vista: v }, replace: true })} />}
    />
  );
}
