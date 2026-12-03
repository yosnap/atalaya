import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { FormularioInforme } from "@/components/informes/formulario-informe";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { informesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/informes/nuevo")({
  head: () => ({ meta: [{ title: "Nuevo informe · Atalaya" }] }),
  component: NuevoInforme,
});

function NuevoInforme() {
  const { webId } = Route.useParams();
  const consulta = useQuery(informesQuery(webId));
  return (
    <div className="flex flex-col gap-4">
      <Link to="/webs/$webId/informes" params={{ webId }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3 self-start" })}>
        <ArrowLeft aria-hidden="true" />
        Informes
      </Link>
      <h2 className="text-base font-semibold">Nuevo informe</h2>
      {consulta.isPending ? (
        <div role="status">
          <span className="sr-only">Cargando</span>
          <Skeleton className="h-40 w-full" />
        </div>
      ) : consulta.isError ? (
        <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la web" />
      ) : consulta.data.puedeGestionar ? (
        <FormularioInforme siteId={webId} />
      ) : (
        <InlineNotice nivel="info">Solo el propietario y los administradores pueden crear informes.</InlineNotice>
      )}
    </div>
  );
}
