import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { DeliveriesTable } from "@/components/informes/deliveries-table";
import { FormularioInforme } from "@/components/informes/formulario-informe";
import { LinkPanel } from "@/components/informes/link-panel";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { informeQuery } from "@/lib/queries";
import { busquedaInformeSchema } from "@/shared/informes-ui";

export const Route = createFileRoute("/_panel/webs/$webId/informes/$informeId")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaInformeSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Informe · Atalaya" }] }),
  component: Informe,
});

function Informe() {
  const { webId, informeId } = Route.useParams();
  const { pestana: pedida } = Route.useSearch();
  const pestana = pedida ?? "ajustes";
  const enlace = "inline-flex min-h-11 items-center px-3 aria-[current=page]:font-semibold aria-[current=page]:underline aria-[current=page]:underline-offset-8";
  const consulta = useQuery(informeQuery(webId, informeId));
  return (
    <div className="flex flex-col gap-4">
      <Link to="/webs/$webId/informes" params={{ webId }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3 self-start" })}>
        <ArrowLeft aria-hidden="true" />
        Informes
      </Link>
      {consulta.isPending ? (
        <div role="status">
          <span className="sr-only">Cargando el informe</span>
          <Skeleton className="h-40 w-full" />
        </div>
      ) : consulta.isError ? (
        <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el informe" />
      ) : (
        <>
          <h2 className="text-base font-semibold">{consulta.data.informe.name}</h2>
          <nav aria-label="Vistas del informe" className="flex flex-wrap">
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: undefined }} aria-current={pestana === "ajustes" ? "page" : undefined} className={enlace}>Ajustes</Link>
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "enlace" }} aria-current={pestana === "enlace" ? "page" : undefined} className={enlace}>Enlace</Link>
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "envios" }} aria-current={pestana === "envios" ? "page" : undefined} className={enlace}>Envíos</Link>
          </nav>
          {pestana === "ajustes" ? (
            <>
              {consulta.data.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver este informe, pero solo el propietario y los administradores pueden cambiarlo.</InlineNotice>}
              <FormularioInforme key={consulta.data.informe.id + consulta.data.informe.createdAt} siteId={webId} informe={consulta.data.informe} soloLectura={!consulta.data.puedeGestionar} />
            </>
          ) : pestana === "enlace" ? (
            <LinkPanel siteId={webId} reportId={informeId} puedeGestionar={consulta.data.puedeGestionar} />
          ) : (
            <DeliveriesTable siteId={webId} reportId={informeId} />
          )}
        </>
      )}
    </div>
  );
}
