import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { UptimeWeb } from "@/components/disponibilidad/uptime";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { uptimeQuery } from "@/lib/queries";
import { busquedaUptimeSchema } from "@/shared/disponibilidad";

export const Route = createFileRoute("/_panel/webs/$webId/disponibilidad/uptime")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaUptimeSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Uptime · Disponibilidad · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { rango } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(uptimeQuery(webId, rango));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando la disponibilidad"
      error="No se ha podido cargar la disponibilidad"
      hijos={(datos) => <UptimeWeb siteId={webId} datos={datos} onRango={(r) => void navegar({ search: { rango: r } })} />}
    />
  );
}
