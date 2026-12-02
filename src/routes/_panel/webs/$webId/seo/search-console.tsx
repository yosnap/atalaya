import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { SearchConsoleSeo } from "@/components/seo/search-console";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoSearchConsoleQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/seo/search-console")({
  head: () => ({ meta: [{ title: "Search Console · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(seoSearchConsoleQuery(webId));
  return <SeccionSeo consulta={consulta} cargando="Cargando Search Console" error="No se ha podido cargar Search Console" hijos={(datos) => <SearchConsoleSeo siteId={webId} datos={datos} />} />;
}
