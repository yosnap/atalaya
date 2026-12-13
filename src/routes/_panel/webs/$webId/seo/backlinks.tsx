import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BacklinksSeo } from "@/components/seo/backlinks";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoBacklinksQuery } from "@/lib/queries";
import { busquedaBacklinksSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/backlinks")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaBacklinksSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Backlinks · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { mes } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoBacklinksQuery(webId, mes));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando backlinks"
      error="No se han podido cargar los backlinks"
      hijos={(datos) => <BacklinksSeo datos={datos} onMes={(m) => void navegar({ search: { mes: m }, replace: true })} />}
    />
  );
}
