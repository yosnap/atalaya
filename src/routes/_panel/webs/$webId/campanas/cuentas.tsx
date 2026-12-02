import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CuentasCampanas } from "@/components/campanas/cuentas-campanas";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { campanasCuentasQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/cuentas")({
  head: () => ({ meta: [{ title: "Cuentas · Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const consulta = useQuery(campanasCuentasQuery(webId));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando="Cargando las cuentas de anuncios"
      error="No se han podido cargar las cuentas de anuncios"
      hijos={(datos) => <CuentasCampanas webId={webId} cuentas={datos.cuentas} />}
    />
  );
}
