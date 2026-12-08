import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { Tarjeta } from "@/components/panel/tarjeta";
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
        <Tarjeta titulo="Sin informes todavía" detalle="Cada informe elige sus secciones y cuándo se envía por correo.">
          <p className="px-4 py-6 text-tenue">
            Todavía no hay informes para esta web. Crea el primero con «Nuevo informe»: podrás elegir las secciones, el periodo y la
            programación del envío.
          </p>
        </Tarjeta>
      ) : (
        <Tarjeta titulo={`${d.informes.length} ${d.informes.length === 1 ? "informe" : "informes"}`} detalle="Marca blanca para el cliente, con las secciones que elijas.">
          <div className="overflow-x-auto">
            <table className="tabla-densa border-collapse text-left">
              <caption className="sr-only">Informes de la web</caption>
              <thead>
                <tr>
                  <th scope="col" className="whitespace-nowrap">Informe</th>
                  <th scope="col" className="whitespace-nowrap">Secciones</th>
                  <th scope="col" className="whitespace-nowrap">Periodo</th>
                  <th scope="col" className="whitespace-nowrap">Programación</th>
                  <th scope="col" className="whitespace-nowrap">Próximo envío</th>
                  <th scope="col" className="whitespace-nowrap">Estado</th>
                </tr>
              </thead>
              <tbody>
                {d.informes.map((i) => (
                  <tr key={i.id}>
                    <th scope="row" className="font-semibold whitespace-nowrap">
                      <Link
                        to="/webs/$webId/informes/$informeId"
                        params={{ webId, informeId: i.id }}
                        search={{ pestana: undefined }}
                        className="underline-offset-4 hover:underline"
                      >
                        {i.name}
                      </Link>
                    </th>
                    <td className="text-tenue">{i.sections.map((s) => REPORT_SECTION_LABELS[s]).join(", ")}</td>
                    <td className="whitespace-nowrap">{REPORT_PERIOD_LABELS[i.period]}</td>
                    <td className="text-tenue">{describirProgramacion(i.schedule)}</td>
                    <td className="whitespace-nowrap font-mono text-xs">
                      {i.nextSendAt ? formatearFechaHora(i.nextSendAt, "Europe/Madrid") : "—"}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${i.active ? "border-positivo text-positivo" : "border-linea-fuerte text-tenue"}`}
                      >
                        {i.active ? "Activo" : "Desactivado"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
      )}
    </section>
  );
}
