import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TraficoBots } from "@/components/analiticas/trafico-bots";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { traficoBotsQuery } from "@/lib/queries";
import { PERIODO_POR_DEFECTO } from "@/shared/analiticas";
import { busquedaTraficoBotsSchema } from "@/shared/bots-ia";

export const Route = createFileRoute("/_panel/webs/$webId/analiticas_/trafico-ia-bots")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaTraficoBotsSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Tráfico de IA y bots · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { periodo } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(traficoBotsQuery(webId, periodo ?? PERIODO_POR_DEFECTO));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando el tráfico de IA y bots</span>
        <Skeleton className="h-60 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el tráfico de IA y bots" />;
  return <TraficoBots webId={webId} datos={consulta.data} onPeriodo={(p) => void navegar({ search: { periodo: p } })} />;
}
