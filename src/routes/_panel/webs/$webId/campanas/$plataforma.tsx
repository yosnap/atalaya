import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { KpisResumen } from "@/components/campanas/kpis-resumen";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { SelectorRango } from "@/components/campanas/selector-rango";
import { SeriesCampanas } from "@/components/campanas/series-campanas";
import { TablaCampanas } from "@/components/campanas/tabla-campanas";
import { EstadoVacio } from "@/components/seo/dato";
import { campanasResumenQuery } from "@/lib/queries";
import { ETIQUETA_PLATAFORMA, PLATAFORMA_DE_SEGMENTO, busquedaCampanasSchema } from "@/shared/campanas-ui";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/$plataforma")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaCampanasSchema.parse(entrada),
  // Una plataforma desconocida en la URL lleva al resumen, sin error.
  beforeLoad: ({ params }) => {
    if (!PLATAFORMA_DE_SEGMENTO[params.plataforma]) throw redirect({ to: "/webs/$webId/campanas", params: { webId: params.webId }, search: { rango: undefined, orden: undefined, pagina: undefined } });
  },
  head: () => ({ meta: [{ title: "Plataforma · Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId, plataforma: segmento } = Route.useParams();
  const plataforma = PLATAFORMA_DE_SEGMENTO[segmento]!;
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(campanasResumenQuery(webId, busqueda.rango, plataforma, busqueda.orden, busqueda.pagina));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando={`Cargando ${ETIQUETA_PLATAFORMA[plataforma]}`}
      error={`No se han podido cargar las campañas de ${ETIQUETA_PLATAFORMA[plataforma]}`}
      hijos={(datos) => {
        const r = datos.resumen;
        const p = r?.platforms[0];
        if (!r || !p) return <EstadoVacio titulo={`Sin cuenta de ${ETIQUETA_PLATAFORMA[plataforma]}`}>Esta web no tiene una cuenta de esta plataforma ligada. Se liga desde la pestaña Cuentas.</EstadoVacio>;
        return (
          <>
            <h2 className="text-lg font-semibold">{ETIQUETA_PLATAFORMA[plataforma]}</h2>
            <p className="text-tenue">Cuenta en <span className="font-mono">{p.currency}</span>, día en <span className="font-mono">{p.timeZone}</span>.</p>
            <SelectorRango valor={busqueda.rango ?? "30-dias"} onCambio={(rango) => void navegar({ search: { ...busqueda, rango: rango === "30-dias" ? undefined : rango, pagina: undefined } })} />
            <KpisResumen kpis={r.totals.kpis} sinConvertir={r.totals.unconverted} avisos={r.warnings} />
            <SeriesCampanas series={r.series} baseDia={p.timeZone} />
            <TablaCampanas webId={webId} plataforma={segmento} lineas={r.campaigns.items} total={r.campaigns.total} pagina={r.campaigns.page} tamano={r.campaigns.pageSize} rango={busqueda.rango} orden={busqueda.orden} />
          </>
        );
      }}
    />
  );
}
