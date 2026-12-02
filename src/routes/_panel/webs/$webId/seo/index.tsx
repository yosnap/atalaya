import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ResumenSeo } from "@/components/seo/resumen";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoResumenQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/seo/")({
  head: () => ({ meta: [{ title: "Resumen · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(seoResumenQuery(webId));
  return <SeccionSeo consulta={consulta} cargando="Cargando el resumen de SEO" error="No se ha podido cargar el resumen de SEO" hijos={(datos) => <ResumenSeo webId={webId} datos={datos} />} />;
}
