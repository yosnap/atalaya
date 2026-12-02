import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ProblemasSeo } from "@/components/seo/problemas";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { seoProblemasQuery } from "@/lib/queries";
import { TODOS, busquedaProblemasSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/problemas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaProblemasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Problemas · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const estado = busqueda.estado ?? "abierto";
  const gravedad = busqueda.gravedad ?? TODOS;
  const consulta = useQuery(seoProblemasQuery(webId, estado, gravedad, busqueda.cursor));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando los problemas de SEO"
      error="No se han podido cargar los problemas de SEO"
      hijos={(datos) => (
        <ProblemasSeo
          webId={webId}
          datos={datos}
          estado={estado}
          gravedad={gravedad}
          cursor={busqueda.cursor}
          onFiltro={(cambio) =>
            void navegar({
              search: {
                estado: (cambio.estado ?? estado) === "abierto" ? undefined : ((cambio.estado ?? estado) as never),
                gravedad: (cambio.gravedad ?? gravedad) === TODOS ? undefined : ((cambio.gravedad ?? gravedad) as never),
                cursor: undefined,
              },
            })
          }
        />
      )}
    />
  );
}
