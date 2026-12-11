import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export type SerieKpi = "clics" | "impresiones" | "ctr" | "posicion";

const COLOR_SERIE: Record<SerieKpi, string> = {
  clics: "bg-serie-clics",
  impresiones: "bg-serie-impresiones",
  ctr: "bg-serie-ctr",
  posicion: "bg-serie-posicion",
};

interface Propiedades {
  rotulo: string;
  cifra: string;
  serie: SerieKpi;
  /** Variación frente al periodo anterior, en porcentaje; null si no hay periodo anterior. */
  variacion?: number | null;
  /** Con `alAlternar` la tarjeta es un botón conmutable (aria-pressed). */
  seleccionada?: boolean;
  alAlternar?: () => void;
  /** En métricas donde bajar es mejorar (posición) se invierte el sentido bueno. */
  menorEsMejor?: boolean;
  className?: string;
}

function Variacion({ valor, menorEsMejor }: { valor: number | null | undefined; menorEsMejor?: boolean }) {
  if (valor === null || valor === undefined) return <span className="text-xs text-tenue">Sin periodo anterior</span>;
  const Icono = valor > 0 ? ArrowUp : valor < 0 ? ArrowDown : Minus;
  const bueno = valor === 0 ? null : menorEsMejor ? valor < 0 : valor > 0;
  const color = bueno === null ? "text-tenue" : bueno ? "text-positivo" : "text-error";
  const texto = `${valor > 0 ? "+" : ""}${valor.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", color)}>
      <Icono className="size-3.5" aria-hidden="true" />
      {texto}
      <span className="sr-only"> frente al periodo anterior</span>
    </span>
  );
}

/** Dato grande con variación; seleccionable cuando gobierna qué serie pinta la gráfica de al lado. */
export function TarjetaKpi({ rotulo, cifra, serie, variacion, seleccionada, alAlternar, menorEsMejor, className }: Propiedades) {
  const cuerpo = (
    <>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className={cn("size-2.5 rounded-sm", COLOR_SERIE[serie])} />
        <span className="dato-rotulo">{rotulo}</span>
      </span>
      <span className="dato-cifra mt-2 block">{cifra}</span>
      <span className="mt-1 block">
        <Variacion valor={variacion} menorEsMejor={menorEsMejor} />
      </span>
    </>
  );
  const clases = cn("tarjeta block w-full p-4 text-left", className);
  if (!alAlternar) return <div className={clases}>{cuerpo}</div>;
  return (
    <button
      type="button"
      aria-pressed={Boolean(seleccionada)}
      onClick={alAlternar}
      className={cn(clases, "min-h-11 cursor-pointer transition-colors hover:bg-hover", seleccionada && "border-linea-fuerte bg-hover shadow-[inset_0_0_0_1px_var(--linea-fuerte)]")}
    >
      {cuerpo}
    </button>
  );
}
