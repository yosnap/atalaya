import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CwvPaginas } from "@/components/disponibilidad/cwv-paginas";
import { CoreWebVitalsSeo } from "@/components/seo/core-web-vitals";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { cwvUrlsQuery, seoCwvQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/disponibilidad/core-web-vitals")({
  head: () => ({ meta: [{ title: "Core Web Vitals · Disponibilidad · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const paginas = useQuery(cwvUrlsQuery(webId));
  const origen = useQuery(seoCwvQuery(webId));
  return (
    <div className="flex flex-col gap-8">
      <SeccionSeo consulta={paginas} cargando="Cargando Core Web Vitals" error="No se ha podido cargar Core Web Vitals" hijos={(datos) => <CwvPaginas siteId={webId} datos={datos} />} />
      {origen.data?.claveGoogle ? <CoreWebVitalsSeo datos={origen.data} /> : null}
    </div>
  );
}
