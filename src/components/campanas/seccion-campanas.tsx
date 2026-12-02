import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import type { SeccionUi } from "@/shared/alertas-ui";

/** Carga, error y módulo apagado comunes de una pantalla de campañas; pinta `hijos` cuando hay datos. */
export function SeccionCampanas<T extends SeccionUi>({ consulta, cargando, error, hijos }: { consulta: UseQueryResult<T>; cargando: string; error: string; hijos: (datos: T) => ReactNode }) {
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
  if (!datos.moduloActivo) {
    return (
      <InlineNotice nivel="aviso" title="El módulo de campañas está apagado en esta web">
        <p>No se leen datos ni se pueden guardar cambios aquí. Actívalo en los módulos de la web para volver a usar esta pantalla.</p>
      </InlineNotice>
    );
  }
  return <div className="flex flex-col gap-6">{hijos(datos)}</div>;
}
