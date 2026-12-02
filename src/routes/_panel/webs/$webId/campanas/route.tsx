import { Link, Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/webs/$webId/campanas")({
  component: CampanasLayout,
});

const SUBPESTANA = "inline-flex min-h-11 items-center rounded-md px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-texto";

function CampanasLayout() {
  const { webId } = Route.useParams();
  const sinBusqueda = { rango: undefined, orden: undefined, pagina: undefined };
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Secciones de campañas" className="flex gap-1 overflow-x-auto">
        <Link to="/webs/$webId/campanas" params={{ webId }} search={sinBusqueda} activeOptions={{ exact: true }} className={SUBPESTANA}>Resumen</Link>
        <Link to="/webs/$webId/campanas/$plataforma" params={{ webId, plataforma: "google-ads" }} search={sinBusqueda} className={SUBPESTANA}>Google Ads</Link>
        <Link to="/webs/$webId/campanas/$plataforma" params={{ webId, plataforma: "meta" }} search={sinBusqueda} className={SUBPESTANA}>Meta Ads</Link>
        <Link to="/webs/$webId/campanas/$plataforma" params={{ webId, plataforma: "tiktok" }} search={sinBusqueda} className={SUBPESTANA}>TikTok Ads</Link>
        <Link to="/webs/$webId/campanas/cruce-ga4" params={{ webId }} search={{ rango: undefined }} className={SUBPESTANA}>Cruce con GA4</Link>
        <Link to="/webs/$webId/campanas/cuentas" params={{ webId }} className={SUBPESTANA}>Cuentas</Link>
        <Link to="/webs/$webId/campanas/alertas" params={{ webId }} className={SUBPESTANA}>Alertas</Link>
      </nav>
      <Outlet />
    </div>
  );
}
