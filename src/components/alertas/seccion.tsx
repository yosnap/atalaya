import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import type { SeccionUi } from "@/shared/alertas-ui";

/** Carga, error y avisos comunes de una pantalla de la sección; pinta `hijos` cuando hay datos. */
export function Seccion<T extends SeccionUi>({ consulta, cargando, error, hijos }: { consulta: UseQueryResult<T>; cargando: string; error: string; hijos: (datos: T) => ReactNode }) {
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">{cargando}</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo={error} />;
  const datos = consulta.data;
  return (
    <div className="flex flex-col gap-6">
      {datos.moduloActivo ? null : (
        <InlineNotice nivel="aviso" title="El módulo de analíticas está apagado en esta web">
          <p>No se leen datos ni se pueden guardar cambios aquí. Actívalo para volver a usar esta pantalla.</p>
        </InlineNotice>
      )}
      {datos.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver esta pantalla, pero solo el propietario y los administradores pueden cambiarla.</InlineNotice>}
      {hijos(datos)}
    </div>
  );
}
