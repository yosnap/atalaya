import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { informesQuery } from "@/lib/queries";
import { describirProgramacion } from "@/shared/informes-ui";
import { REPORT_PERIOD_LABELS, REPORT_SECTION_LABELS } from "@/shared/report-schema";

export const Route = createFileRoute("/_panel/webs/$webId/informes/")({
  head: () => ({ meta: [{ title: "Informes de la web · Atalaya" }] }),
  component: Informes,
});

function Informes() {
  const { webId } = Route.useParams();
  const consulta = useQuery(informesQuery(webId));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando los informes</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar los informes" />;
  const d = consulta.data;
  return (
    <section aria-labelledby="titulo-informes" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="titulo-informes" className="text-base font-semibold">Informes</h2>
          <p className="mt-1 text-tenue">Informes de marca blanca para el cliente: eliges las secciones y cuándo se envían por correo.</p>
        </div>
        {d.puedeGestionar ? (
          <Link to="/webs/$webId/informes/nuevo" params={{ webId }} className={buttonVariants({})}>
            <Plus aria-hidden="true" />
            Nuevo informe
          </Link>
        ) : null}
      </div>
      {d.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver los informes, pero solo el propietario y los administradores pueden cambiarlos.</InlineNotice>}
      {d.informes.length === 0 ? (
        <p className="text-tenue">Todavía no hay informes para esta web.</p>
      ) : (
        <ul className="divide-y divide-linea rounded-md border border-linea bg-panel">
          {d.informes.map((i) => (
            <li key={i.id}>
              <Link to="/webs/$webId/informes/$informeId" params={{ webId, informeId: i.id }} search={{ pestana: undefined }} className="flex min-h-11 flex-col gap-1 p-3 hover:bg-hover">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{i.name}</span>
                  {i.active ? null : <span className="rounded-sm border border-linea-fuerte px-1.5 text-sm text-tenue">Desactivado</span>}
                </span>
                <span className="text-tenue">
                  {i.sections.map((s) => REPORT_SECTION_LABELS[s]).join(", ")} · {REPORT_PERIOD_LABELS[i.period]}
                </span>
                <span className="text-tenue">
                  {describirProgramacion(i.schedule)}
                  {i.nextSendAt ? ` · Próximo envío: ${formatearFechaHora(i.nextSendAt, "Europe/Madrid")}` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
