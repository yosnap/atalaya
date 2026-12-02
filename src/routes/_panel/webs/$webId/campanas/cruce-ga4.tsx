import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CruceGa4 } from "@/components/campanas/cruce-ga4";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { SelectorRango } from "@/components/campanas/selector-rango";
import { campanasCruceQuery } from "@/lib/queries";
import { busquedaRangoSchema } from "@/shared/campanas-ui";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/cruce-ga4")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaRangoSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Cruce con GA4 · Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { rango } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(campanasCruceQuery(webId, rango));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando="Cargando el cruce con GA4"
      error="No se ha podido cargar el cruce con GA4"
      hijos={(datos) => (
        <>
          <SelectorRango valor={rango ?? "30-dias"} onCambio={(r) => void navegar({ search: { rango: r === "30-dias" ? undefined : r } })} />
          <CruceGa4 cruce={datos.cruce} />
        </>
      )}
    />
  );
}
