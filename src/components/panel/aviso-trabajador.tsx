import { useQuery } from "@tanstack/react-query";
import { ServerCrash } from "lucide-react";
import { estadoTrabajadorQuery } from "@/lib/queries";
import { formatearFechaHora } from "@/lib/format";

/**
 * Aviso bajo la cabecera cuando el trabajador lleva más de 26 horas sin ejecutar nada: explica la causa real de que
 * los datos no se actualicen en lugar de dejar solo un «desfasado» en cada fuente. Fondo e icono, sin franja lateral.
 */
export function AvisoTrabajador({ esGestor }: { esGestor: boolean }) {
  const consulta = useQuery({ ...estadoTrabajadorQuery(), enabled: esGestor });
  const estado = consulta.data;
  if (!esGestor || !estado?.parado) return null;
  return (
    <p role="status" data-aviso-trabajador className="flex items-start gap-2 border-b border-error bg-error-fondo px-4 py-2 text-sm text-error md:px-8">
      <ServerCrash className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <strong className="font-semibold">El trabajador no está en marcha.</strong>{" "}
        {estado.ultimaEjecucion
          ? `No ha ejecutado ninguna lectura desde el ${formatearFechaHora(estado.ultimaEjecucion)}, así que los datos no se actualizan.`
          : "No consta ninguna ejecución, así que los datos no se actualizan."}{" "}
        Revisa el contenedor del trabajador en el servidor.
      </span>
    </p>
  );
}
