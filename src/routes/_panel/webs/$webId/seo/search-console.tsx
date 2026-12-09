import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchConsoleSeo } from "@/components/seo/search-console";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoConsultasQuery, seoSearchConsoleQuery } from "@/lib/queries";
import { busquedaConsultasSeoSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/search-console")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaConsultasSeoSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Search Console · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoSearchConsoleQuery(webId));
  const consultas = useQuery(seoConsultasQuery(webId, busqueda));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando Search Console"
      error="No se ha podido cargar Search Console"
      hijos={(datos) => (
        <SearchConsoleSeo
          siteId={webId}
          datos={datos}
          consultas={consultas}
          busqueda={busqueda}
          onBuscar={(cambio) => void navegar({ search: { ...busqueda, ...cambio }, replace: true })}
        />
      )}
    />
  );
}