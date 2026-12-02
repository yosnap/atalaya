import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CoreWebVitalsSeo } from "@/components/seo/core-web-vitals";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoCwvQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/seo/core-web-vitals")({
  head: () => ({ meta: [{ title: "Core Web Vitals · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(seoCwvQuery(webId));
  return <SeccionSeo consulta={consulta} cargando="Cargando Core Web Vitals" error="No se ha podido cargar Core Web Vitals" hijos={(datos) => <CoreWebVitalsSeo datos={datos} />} />;
}
