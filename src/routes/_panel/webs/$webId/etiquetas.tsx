import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { PanelComprobador, PanelGtm } from "@/components/alertas/etiquetas-paneles";
import { ComprobarEtiquetasAhora } from "@/components/alertas/comprobar-etiquetas";
import { PaginasClave } from "@/components/alertas/paginas-clave";
import { Seccion } from "@/components/alertas/seccion";
import { TabsEnlaces } from "@/components/ui/tabs";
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
  return (
    <Seccion
      consulta={consulta}
      cargando="Cargando las etiquetas"
      error="No se han podido cargar las etiquetas"
      hijos={(d) => (
        <section aria-labelledby="titulo-etiquetas">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="titulo-etiquetas" className="text-base font-semibold">Etiquetas</h2>
            <div className="flex items-center gap-2">
              <ComprobarEtiquetasAhora siteId={webId} puedeGestionar={d.puedeGestionar} />
              <TabsEnlaces
                etiqueta="Vistas de etiquetas"
                value={pestana}
                items={[
                  { value: "gtm", etiqueta: "Google Tag Manager", enlace: { to: "/webs/$webId/etiquetas" as const, params: { webId }, search: { pestana: undefined } } },
                  { value: "comprobador", etiqueta: "Comprobador de páginas", enlace: { to: "/webs/$webId/etiquetas" as const, params: { webId }, search: { pestana: "comprobador" as const } } },
                ]}
              />
            </div>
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
