import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { GananciasRapidas } from "@/components/seo/ganancias";
import { gananciasRapidasQuery } from "@/lib/queries";
import { busquedaGananciasSchema, vistaDesdeUrl } from "@/shared/ganancias";

export const Route = createFileRoute("/_panel/webs/$webId/ganancias-rapidas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaGananciasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Ganancias rápidas · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { tipo } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(gananciasRapidasQuery(webId));
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Ganancias rápidas</h2>
      <GananciasRapidas siteId={webId} consulta={consulta} vista={vistaDesdeUrl(tipo)} onVista={(v) => void navegar({ search: { tipo: v } })} />
    </div>
  );
}
