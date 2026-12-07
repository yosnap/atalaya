import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { PanelComprobador, PanelGtm } from "@/components/alertas/etiquetas-paneles";
import { PaginasClave } from "@/components/alertas/paginas-clave";
import { Seccion } from "@/components/alertas/seccion";
import { etiquetasQuery } from "@/lib/queries";
import { busquedaEtiquetasSchema } from "@/shared/alertas-ui";

export const Route = createFileRoute("/_panel/webs/$webId/etiquetas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaEtiquetasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Etiquetas de la web · Atalaya" }] }),
  component: Etiquetas,
});

function Etiquetas() {
  const { webId } = Route.useParams();
  const { pestana: pedida } = Route.useSearch();
  const pestana = pedida ?? "gtm";
  const consulta = useQuery(etiquetasQuery(webId));
  const enlace = "inline-flex min-h-11 items-center px-3 aria-[current=page]:font-semibold aria-[current=page]:underline aria-[current=page]:underline-offset-8";
  return (
    <Seccion
      consulta={consulta}
      cargando="Cargando las etiquetas"
      error="No se han podido cargar las etiquetas"
      hijos={(d) => (
        <section aria-labelledby="titulo-etiquetas">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="titulo-etiquetas" className="text-base font-semibold">Etiquetas</h2>
            <nav aria-label="Vistas de etiquetas" className="flex">
              <Link to="/webs/$webId/etiquetas" params={{ webId }} search={{ pestana: undefined }} aria-current={pestana === "gtm" ? "page" : undefined} className={enlace}>Google Tag Manager</Link>
              <Link to="/webs/$webId/etiquetas" params={{ webId }} search={{ pestana: "comprobador" }} aria-current={pestana === "comprobador" ? "page" : undefined} className={enlace}>Comprobador de páginas</Link>
            </nav>
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {pestana === "gtm" ? (
              <PanelGtm hallazgos={d.gtm} conectado={d.gtmConectado} />
            ) : (
              <>
                <PanelComprobador comprobaciones={d.comprobaciones} paginasClave={d.paginasClave} />
                <PaginasClave siteId={webId} paginas={d.paginasClave} puedeGestionar={d.puedeGestionar} />
              </>
            )}
          </div>
        </section>
      )}
    />
  );
}
