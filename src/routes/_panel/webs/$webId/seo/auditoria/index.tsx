import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AuditoriaSeo } from "@/components/seo/auditoria";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoAuditoriaQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/seo/auditoria/")({
  head: () => ({ meta: [{ title: "Auditoría · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(seoAuditoriaQuery(webId));
  return <SeccionSeo consulta={consulta} cargando="Cargando la auditoría" error="No se ha podido cargar la auditoría" hijos={(datos) => <AuditoriaSeo siteId={webId} datos={datos} />} />;
}