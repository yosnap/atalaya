import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertasCampanas } from "@/components/campanas/alertas-campanas";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { campanasCuentasQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/alertas")({
  head: () => ({ meta: [{ title: "Alertas · Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(campanasCuentasQuery(webId));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando="Cargando las alertas de campañas"
      error="No se han podido cargar las alertas de campañas"
      hijos={(datos) => <AlertasCampanas siteId={webId} datos={datos} />}
    />
  );
}
