import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { GananciasRapidas } from "@/components/seo/ganancias";
import { gananciasRapidasQuery } from "@/lib/queries";
import { registrarTipoGananciasInvalido } from "@/server/ui/search-console-functions";
import { busquedaGananciasSchema, esVistaDeCruce, tipoGananciasInvalido, vistaDesdeUrl } from "@/shared/ganancias";

export const Route = createFileRoute("/_panel/webs/$webId/ganancias-rapidas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaGananciasSchema.parse({ tipo: entrada.tipo === undefined ? undefined : String(entrada.tipo).slice(0, 100) }),
  beforeLoad: async ({ search, params }) => {
    const invalido = tipoGananciasInvalido(search.tipo);
    if (invalido === undefined) return;
    await registrarTipoGananciasInvalido({ data: { siteId: params.webId, tipo: invalido } }).catch(() => undefined);
    throw redirect({ to: "/webs/$webId/ganancias-rapidas", params, search: {}, replace: true });
  },
  head: () => ({ meta: [{ title: "Ganancias rápidas · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { tipo } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const vista = vistaDesdeUrl(tipo);
  const consulta = useQuery({ ...gananciasRapidasQuery(webId, esVistaDeCruce(vista), vista === "oportunidades-enlaces-internos"), placeholderData: keepPreviousData });
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Ganancias rápidas</h2>
      <GananciasRapidas siteId={webId} consulta={consulta} vista={vista} onVista={(v) => void navegar({ search: { tipo: v } })} />
    </div>
  );
}
