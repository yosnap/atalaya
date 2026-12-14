import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { VisibilidadIa } from "@/components/seo/visibilidad-ia";
import { visibilidadIaQuery } from "@/lib/queries";
import { busquedaVisibilidadIaSchema } from "@/shared/seo-ui";

export const Route = createFileRoute("/_panel/webs/$webId/seo/visibilidad-ia")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaVisibilidadIaSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Visibilidad en IA · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { vista, semana } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery({ ...visibilidadIaQuery(webId, semana), placeholderData: (previa) => previa });
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando la visibilidad en IA"
      error="No se ha podido cargar la visibilidad en IA"
      hijos={(datos) => (
        <VisibilidadIa
          siteId={webId}
          datos={datos}
          vista={vista ?? "visibilidad"}
          onVista={(v) => void navegar({ search: (previa) => ({ ...previa, vista: v }), replace: true })}
          onSemana={(s) => void navegar({ search: (previa) => ({ ...previa, semana: s }), replace: true })}
        />
      )}
    />
  );
}
