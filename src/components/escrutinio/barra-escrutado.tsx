import { AlertTriangle, CircleCheck, CircleDashed, Clock, Unplug, type LucideIcon } from "lucide-react";
import { formatearFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ETIQUETA_FUENTE, type EstadoFuenteUi, type FuenteFichaUi } from "@/shared/ui-contract";

/** Color de serie de cada fuente; las demás toman el color de «otras». */
export function colorSerie(source: string): string {
  if (source === "ga4") return "var(--serie-ga4)";
  if (source === "search_console") return "var(--serie-search-console)";
  if (source === "cloudflare") return "var(--serie-cloudflare)";
  return "var(--serie-otra)";
}

const ESTADOS: Record<EstadoFuenteUi, { texto: string; icono: LucideIcon; clases: string }> = {
  al_dia: { texto: "Al día", icono: CircleCheck, clases: "text-tenue" },
  desfasado: { texto: "Con retraso", icono: Clock, clases: "font-medium text-ambar-texto" },
  sin_datos: { texto: "Sin datos", icono: CircleDashed, clases: "text-tenue" },
  error: { texto: "Error de lectura", icono: AlertTriangle, clases: "font-medium text-error" },
  desconectada: { texto: "Desconectada", icono: Unplug, clases: "font-medium text-error" },
};

const DIA_MS = 86_400_000;

function aMs(dia: string): number {
  return Date.parse(`${dia}T00:00:00Z`);
}

/** Porcentaje del periodo leído: del primer día al último con datos. Solo con datos reales; si no, `null`. */
export function porcentajeEscrutado(estado: EstadoFuenteUi, ultimoDia: string | null, desde: string, hasta: string): number | null {
  if (estado === "al_dia") return 100;
  if (estado !== "desfasado" || !ultimoDia) return null;
  const total = Math.round((aMs(hasta) - aMs(desde)) / DIA_MS) + 1;
  const leidos = Math.round((aMs(ultimoDia) - aMs(desde)) / DIA_MS) + 1;
  if (!(total > 0) || Number.isNaN(leidos)) return null;
  return Math.max(0, Math.min(100, Math.round((leidos / total) * 100)));
}

function diaLegible(dia: string): string {
  const [anio, mes, d] = dia.split("-");
  return `${d}/${mes}/${anio}`;
}

interface Propiedades {
  fuente: FuenteFichaUi;
  /** Primer y último día del periodo que se está leyendo (`AAAA-MM-DD`). */
  desde: string;
  hasta: string;
  /** Versión de una sola línea para listados. */
  compacta?: boolean;
}

/**
 * Barra de «escrutado» de una fuente: color de serie, porcentaje del periodo leído (si hay datos para
 * calcularlo), estado dicho con texto e icono, y cuándo se leyó por última vez.
 */
export function BarraEscrutado({ fuente, desde, hasta, compacta = false }: Propiedades) {
  const nombre = ETIQUETA_FUENTE[fuente.source] ?? fuente.source;
  const { texto, icono: Icono, clases } = ESTADOS[fuente.estado];
  const pct = porcentajeEscrutado(fuente.estado, fuente.ultimoDia, desde, hasta);
  const color = colorSerie(fuente.source);
  const retraso = fuente.estado === "desfasado";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 font-medium">
        <span className="min-w-0 truncate">{nombre}</span>
        <span className="shrink-0 font-mono text-sm">{pct !== null ? `${pct} %` : "Sin leer"}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`Escrutado de ${nombre}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? 0}
        aria-valuetext={pct !== null ? `${pct} %` : "Sin leer"}
        className={cn("mt-1.5 overflow-hidden rounded-full bg-serie-pista", compacta ? "h-1.5" : "h-2.5")}
      >
        <span className="block h-full rounded-full" style={{ width: `${pct ?? 0}%`, background: color }} />
      </div>
      <p className={cn("mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs", clases)}>
        <Icono className="size-3.5 shrink-0" aria-hidden="true" />
        {texto}
        {retraso && fuente.ultimoDia ? <>. Último dato: <span className="font-mono">{diaLegible(fuente.ultimoDia)}</span></> : null}
      </p>
      {!compacta ? (
        <p className="mt-0.5 text-xs text-tenue">
          {fuente.ultimaLecturaOk ? <>Leída <span className="font-mono">{formatearFechaHora(fuente.ultimaLecturaOk)}</span></> : "Sin lecturas correctas todavía"}
          {fuente.label ? <> · <span className="font-mono">{fuente.label}</span></> : null}
        </p>
      ) : null}
    </div>
  );
}

interface PropiedadesColumna {
  fuentes: FuenteFichaUi[];
  desde: string;
  hasta: string;
  className?: string;
}

/** Columna «Fuentes»: una barra de escrutado por fuente conectada, o un estado vacío si no hay ninguna. */
export function ColumnaFuentes({ fuentes, desde, hasta, className }: PropiedadesColumna) {
  return (
    <section aria-labelledby="titulo-fuentes" className={cn("rounded-md border border-linea bg-panel p-4", className)}>
      <h2 id="titulo-fuentes" className="text-sm font-semibold">Fuentes: escrutado</h2>
      {fuentes.length === 0 ? (
        <p className="mt-2 text-tenue">Esta web no tiene fuentes conectadas.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {fuentes.map((f) => (
            <li key={f.connectionId}>
              <BarraEscrutado fuente={f} desde={desde} hasta={hasta} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 border-t border-linea pt-3 text-xs text-tenue">
        Cada fuente falla por separado. Los días sin escrutar no se dan por buenos.
      </p>
    </section>
  );
}
