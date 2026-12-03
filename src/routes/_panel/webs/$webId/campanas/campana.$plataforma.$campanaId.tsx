import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { DetalleCampana } from "@/components/campanas/detalle-campana";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { SelectorRango } from "@/components/campanas/selector-rango";
import { EstadoVacio } from "@/components/seo/dato";
import { campanaDetalleQuery } from "@/lib/queries";
import { PLATAFORMA_DE_SEGMENTO, busquedaRangoSchema } from "@/shared/campanas-ui";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/campana/$plataforma/$campanaId")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaRangoSchema.parse(entrada),
  beforeLoad: ({ params }) => {
    if (!PLATAFORMA_DE_SEGMENTO[params.plataforma]) throw redirect({ to: "/webs/$webId/campanas", params: { webId: params.webId }, search: { rango: undefined, orden: undefined, pagina: undefined } });
  },
  head: () => ({ meta: [{ title: "Campaña · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId, plataforma, campanaId } = Route.useParams();
  const { rango } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(campanaDetalleQuery(webId, PLATAFORMA_DE_SEGMENTO[plataforma]!, campanaId, rango));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando="Cargando la campaña"
      error="No se ha podido cargar la campaña"
      hijos={(datos) =>
        !datos.detalle ? (
          <EstadoVacio titulo="La campaña no existe">No hay ninguna campaña con ese identificador en las cuentas de esta web.</EstadoVacio>
        ) : (
          <>
            <SelectorRango valor={rango ?? "30-dias"} onCambio={(r) => void navegar({ search: { rango: r === "30-dias" ? undefined : r } })} />
            <DetalleCampana detalle={datos.detalle} siteId={webId} />
          </>
        )
      }
    />
  );
}
