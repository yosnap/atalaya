import { AlertTriangle, CircleCheck, CircleDashed, Clock, Unplug, type LucideIcon } from "lucide-react";
import type { FreshnessState } from "@/server/sync/freshness";
import { formatearFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";

const ESTADOS: Record<FreshnessState, { etiqueta: string; icono: LucideIcon; clases: string }> = {
  al_dia: { etiqueta: "Al día", icono: CircleCheck, clases: "text-texto" },
  desfasado: { etiqueta: "Desfasado", icono: Clock, clases: "text-texto" },
  sin_datos: { etiqueta: "Sin datos", icono: CircleDashed, clases: "text-tenue" },
  error: { etiqueta: "Error de lectura", icono: AlertTriangle, clases: "text-error" },
  desconectada: { etiqueta: "Desconectada", icono: Unplug, clases: "text-error" },
};

interface Propiedades {
  estado: FreshnessState;
  /** Último día con datos (`AAAA-MM-DD`) en la base de día de la fuente. */
  ultimoDia?: string | null;
  /** Instante UTC (ISO) de la última lectura correcta; se muestra en la zona del navegador. */
  ultimaLecturaOk?: string | null;
  className?: string;
}

function diaLegible(dia: string): string {
  const [anio, mes, d] = dia.split("-");
  return `${d}/${mes}/${anio}`;
}

/**
 * Estado de frescura de una fuente. El estado se dice con texto e icono (nunca solo con color) y el ámbar
 * queda reservado a «ha cambiado», por eso aquí no se usa.
 */
export function FreshnessBadge({ estado, ultimoDia, ultimaLecturaOk, className }: Propiedades) {
  const { etiqueta, icono: Icono, clases } = ESTADOS[estado];
  const detalle = [
    ultimoDia ? `Último día ${diaLegible(ultimoDia)}` : null,
    ultimaLecturaOk ? `Leído ${formatearFechaHora(ultimaLecturaOk)}` : null,
  ].filter(Boolean);
  return (
    <span className={cn("inline-flex min-h-6 flex-wrap items-center gap-x-2 gap-y-0.5", className)}>
      <span className={cn("inline-flex items-center gap-1.5 font-medium", clases)}>
        <Icono className="size-4 shrink-0" aria-hidden="true" />
        {etiqueta}
      </span>
      {detalle.length > 0 ? <span className="font-mono text-xs text-tenue">{detalle.join(" · ")}</span> : null}
    </span>
  );
}
