import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { DeliveriesTable } from "@/components/informes/deliveries-table";
import { FormularioInforme } from "@/components/informes/formulario-informe";
import { PdfButton } from "@/components/informes/pdf-button";
import { unwrap } from "@/lib/app-error";
import { descargarPdfInforme, pedirPdfInforme } from "@/server/ui/informes-functions";
import { LinkPanel } from "@/components/informes/link-panel";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { informeQuery } from "@/lib/queries";
import { busquedaInformeSchema, pestanaInforme, type PestanaInforme } from "@/shared/informes-ui";
import { InformeInterno } from "@/components/informes/informe-interno";
import { VistaPrevia } from "@/components/informes/vista-previa";

export const Route = createFileRoute("/_panel/webs/$webId/informes/$informeId")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaInformeSchema.parse(entrada),
  component: Informe,
});

/** Título de la pestaña: cada vista del informe tiene el suyo. */
const TITULOS: Record<PestanaInforme, string> = {
  ajustes: "Ajustes del informe · Atalaya",
  "vista-previa": "Vista previa del informe · Atalaya",
  interno: "Informe interno · Atalaya",
  enlace: "Enlace del informe · Atalaya",
  envios: "Envíos del informe · Atalaya",
};

function Informe() {
  const { webId, informeId } = Route.useParams();
  const { pestana: pedida } = Route.useSearch();
  // Un valor raro cae en Ajustes, nunca en otra pestaña por accidente.
  const pestana = pestanaInforme(pedida);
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{consulta.data.informe.name}</h2>
            {consulta.data.puedeGestionar ? (
            <PdfButton
              pedir={async () => unwrap(await pedirPdfInforme({ data: { siteId: webId, reportId: informeId } }))}
              bajar={async () => {
                const { base64 } = unwrap(await descargarPdfInforme({ data: { siteId: webId, reportId: informeId } }));
                return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "application/pdf" });
              }}
            />
            ) : null}
          </div>
          <nav aria-label="Vistas del informe" className="flex flex-wrap">
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: undefined }} aria-current={pestana === "ajustes" ? "page" : undefined} className={enlace}>Ajustes</Link>
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "vista-previa" }} aria-current={pestana === "vista-previa" ? "page" : undefined} className={enlace}>Vista previa</Link>
            {consulta.data.puedeGestionar ? (
              <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "interno" }} aria-current={pestana === "interno" ? "page" : undefined} className={enlace}>Informe interno</Link>
            ) : null}
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "enlace" }} aria-current={pestana === "enlace" ? "page" : undefined} className={enlace}>Enlace</Link>
            <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId }} search={{ pestana: "envios" }} aria-current={pestana === "envios" ? "page" : undefined} className={enlace}>Envíos</Link>
          </nav>
          <title>{TITULOS[pestana]}</title>
          {pestana === "ajustes" ? (
            <>
              {consulta.data.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver este informe, pero solo el propietario y los administradores pueden cambiarlo.</InlineNotice>}
              <FormularioInforme key={consulta.data.informe.id + consulta.data.informe.createdAt} siteId={webId} informe={consulta.data.informe} soloLectura={!consulta.data.puedeGestionar} />
            </>
          ) : pestana === "vista-previa" ? (
            <VistaPrevia siteId={webId} reportId={informeId} />
          ) : pestana === "interno" ? (
            consulta.data.puedeGestionar ? (
              <InformeInterno siteId={webId} reportId={informeId} />
            ) : (
              <InlineNotice nivel="info" title="Solo para quien gestiona">El informe interno lo ve el propietario y los administradores del espacio.</InlineNotice>
            )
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
