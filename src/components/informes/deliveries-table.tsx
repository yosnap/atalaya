import { useQuery } from "@tanstack/react-query";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { enviosInformeQuery } from "@/lib/queries";
import { ESTADO_ENVIO } from "@/shared/informes-ui";

/** Historial de envíos por correo de un informe, con su estado y, si algo falló, qué hacer. */
export function DeliveriesTable({ siteId, reportId }: { siteId: string; reportId: string }) {
  const consulta = useQuery(enviosInformeQuery(siteId, reportId));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando los envíos</span>
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar los envíos" />;
  const envios = consulta.data;
  if (envios.length === 0) return <p className="text-tenue">Todavía no se ha enviado este informe.</p>;
  const avisos = [...new Set(envios.map((e) => ESTADO_ENVIO[e.status].aviso).filter((a): a is string => a !== null))];
  return (
    <section aria-labelledby="titulo-envios" className="flex flex-col gap-3">
      <h3 id="titulo-envios" className="text-base font-semibold">Envíos</h3>
      {avisos.map((a) => (
        <InlineNotice key={a} nivel="aviso">{a}</InlineNotice>
      ))}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <caption className="sr-only">Historial de envíos del informe, del más reciente al más antiguo</caption>
          <thead>
            <tr className="border-b border-linea">
              <th scope="col" className="p-2 font-semibold">Periodo</th>
              <th scope="col" className="p-2 font-semibold">Programado</th>
              <th scope="col" className="p-2 font-semibold">Estado</th>
              <th scope="col" className="p-2 font-semibold">Intentos</th>
              <th scope="col" className="p-2 font-semibold">Enviado</th>
            </tr>
          </thead>
          <tbody>
            {envios.map((e) => (
              <tr key={e.id} className="border-b border-linea">
                <td className="p-2">{e.periodKey}</td>
                <td className="p-2">{formatearFechaHora(e.scheduledFor, "Europe/Madrid")}</td>
                <td className="p-2">
                  <span className="rounded-sm border border-linea-fuerte px-1.5">{ESTADO_ENVIO[e.status].etiqueta}</span>
                  {e.errorCode ? <span className="ml-2 text-tenue">({e.errorCode})</span> : null}
                </td>
                <td className="p-2">{e.attempts}</td>
                <td className="p-2">{e.sentAt ? formatearFechaHora(e.sentAt, "Europe/Madrid") : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
