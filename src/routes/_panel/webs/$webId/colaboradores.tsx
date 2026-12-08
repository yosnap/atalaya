import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { DialogoInvitar } from "@/components/colaboradores/dialogo-invitar";
import { ListasColaboradores } from "@/components/colaboradores/listas-colaboradores";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { colaboradoresQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/colaboradores")({
  head: () => ({ meta: [{ title: "Colaboradores · Atalaya" }] }),
  component: Colaboradores,
});

function Colaboradores() {
  const { webId } = Route.useParams();
  const consulta = useQuery(colaboradoresQuery(webId));
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Colaboradores</h2>
          <p className="mt-1 text-tenue">
            Personas invitadas por correo con acceso solo a su web: asesor de chat, informes e historial de seguimiento, según los permisos que les des.
          </p>
        </div>
        <DialogoInvitar siteId={webId} />
      </div>
      <div className="mt-6">
        {consulta.data ? (
          <ListasColaboradores siteId={webId} colaboradores={consulta.data.colaboradores} pendientes={consulta.data.pendientes} />
        ) : consulta.isError ? (
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar los colaboradores" />
        ) : (
          <Skeleton className="h-40 w-full" role="status" aria-label="Cargando los colaboradores" />
        )}
      </div>
    </div>
  );
}