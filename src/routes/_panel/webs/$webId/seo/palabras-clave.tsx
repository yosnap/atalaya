import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PalabrasSeo } from "@/components/seo/palabras";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoPalabrasQuery } from "@/lib/queries";
import { busquedaPosicionesSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/palabras-clave")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaPosicionesSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Palabras clave · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { palabra } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(seoPalabrasQuery(webId));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando las palabras clave"
      error="No se han podido cargar las palabras clave"
      hijos={(datos) => <PalabrasSeo siteId={webId} datos={datos} palabra={palabra} onElegir={(id) => void navegar({ search: { palabra: id }, replace: true })} />}
    />
  );
}
