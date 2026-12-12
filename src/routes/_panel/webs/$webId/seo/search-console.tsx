import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchConsoleSeo } from "@/components/seo/search-console";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { cambiosBusquedasQuery, searchConsoleInformeQuery, seoSearchConsoleQuery } from "@/lib/queries";
import { busquedaSearchConsoleSchema } from "@/shared/search-console-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/search-console")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaSearchConsoleSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Search Console · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  // Cada cambio de vista es una entrada de historial: atrás y adelante recorren rango, pestaña, filtros y página.
  const navegar = useNavigate({ from: Route.fullPath });
  const informe = useQuery(searchConsoleInformeQuery(webId, busqueda));
  const base = useQuery(seoSearchConsoleQuery(webId));
  const cambios = useQuery(cambiosBusquedasQuery(webId, busqueda["tipo-busqueda"]));
  return (
    <SeccionSeo
      consulta={informe}
      cargando="Cargando Search Console"
      error="No se ha podido cargar Search Console"
      hijos={(datos) => (
        <SearchConsoleSeo siteId={webId} informe={datos} base={base.data} cambios={cambios} busqueda={busqueda} onBuscar={(cambio) => void navegar({ search: { ...busqueda, ...cambio } })} />
      )}
    />
  );
}
