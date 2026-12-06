import { useQuery } from "@tanstack/react-query";
import { ErrorPanel } from "@/components/error-panel";
import { VistaInforme } from "@/components/informe-publico/vista-informe";
import { Skeleton } from "@/components/ui/skeleton";
import { vistaPreviaInformeQuery } from "@/lib/queries";

/**
 * Vista previa del informe: exactamente la presentación del cliente, con una banda que lo avisa. No crea
 * enlaces, no envía nada y no gasta IA: la composición la hace el servidor sin resumen generado.
 */
export function VistaPrevia({ siteId, reportId }: { siteId: string; reportId: string }) {
  const consulta = useQuery(vistaPreviaInformeQuery(siteId, reportId));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Preparando la vista previa</span>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (consulta.isError) {
    return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido preparar la vista previa" />;
  }
  return <VistaInforme informe={consulta.data.vista} modo="previa" />;
}