import { Link, Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_panel/webs/$webId/seo")({
  component: SeoLayout,
});

const SUBPESTANA = "inline-flex min-h-11 items-center rounded-md px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-texto";

function SeoLayout() {
  const { webId } = Route.useParams();
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Secciones de SEO" className="flex gap-1 overflow-x-auto">
        <Link to="/webs/$webId/seo" params={{ webId }} activeOptions={{ exact: true }} className={SUBPESTANA}>Resumen</Link>
        <Link to="/webs/$webId/seo/search-console" params={{ webId }} className={SUBPESTANA}>Search Console</Link>
        <Link to="/webs/$webId/seo/core-web-vitals" params={{ webId }} className={SUBPESTANA}>Core Web Vitals</Link>
        <Link to="/webs/$webId/seo/palabras-clave" params={{ webId }} search={{ palabra: undefined }} className={SUBPESTANA}>Palabras clave</Link>
        <Link to="/webs/$webId/seo/investigacion" params={{ webId }} search={{ run: undefined, pagina: undefined }} className={SUBPESTANA}>Investigación</Link>
        <Link to="/webs/$webId/seo/auditoria" params={{ webId }} className={SUBPESTANA}>Auditoría</Link>
        <Link to="/webs/$webId/seo/problemas" params={{ webId }} search={{ estado: undefined, gravedad: undefined }} className={SUBPESTANA}>Problemas</Link>
      </nav>
      <Outlet />
    </div>
  );
}
