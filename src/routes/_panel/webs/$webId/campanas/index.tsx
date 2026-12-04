import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { KpisResumen } from "@/components/campanas/kpis-resumen";
import { Plataformas } from "@/components/campanas/plataformas";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { SelectorRango } from "@/components/campanas/selector-rango";
import { SeriesCampanas } from "@/components/campanas/series-campanas";
import { TablaCampanas } from "@/components/campanas/tabla-campanas";
import { PendientesEscritura } from "@/components/campanas/pendientes-escritura";
import { EstadoVacio } from "@/components/seo/dato";
import { campanasResumenQuery } from "@/lib/queries";
import { busquedaCampanasSchema } from "@/shared/campanas-ui";

export const Route = createFileRoute("/_panel/webs/$webId/campanas/")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaCampanasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(campanasResumenQuery(webId, busqueda.rango, undefined, busqueda.orden, busqueda.pagina));
  return (
    <SeccionCampanas
      consulta={consulta}
      cargando="Cargando el resumen de campañas"
      error="No se ha podido cargar el resumen de campañas"
      hijos={(datos) => {
        const r = datos.resumen;
        if (!r) return <EstadoVacio titulo="Sin datos de campañas">No hay cuentas de anuncios ligadas a esta web todavía.</EstadoVacio>;
        return (
          <>
            <SelectorRango valor={busqueda.rango ?? "30-dias"} onCambio={(rango) => void navegar({ search: { ...busqueda, rango: rango === "30-dias" ? undefined : rango, pagina: undefined } })} />
            <KpisResumen kpis={r.totals.kpis} sinConvertir={r.totals.unconverted} avisos={r.warnings} />
            <SeriesCampanas series={r.series} baseDia="UTC" />
            <Plataformas webId={webId} rango={busqueda.rango} plataformas={r.platforms} frescura={r.freshness} />
            <PendientesEscritura siteId={webId} />
            <section aria-labelledby="campanas-titulo" className="flex flex-col gap-3">
              <h2 id="campanas-titulo" className="text-lg font-semibold">Campañas</h2>
              <TablaCampanas webId={webId} lineas={r.campaigns.items} total={r.campaigns.total} pagina={r.campaigns.page} tamano={r.campaigns.pageSize} rango={busqueda.rango} orden={busqueda.orden} />
            </section>
          </>
        );
      }}
    />
  );
}
