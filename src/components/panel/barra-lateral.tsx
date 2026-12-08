import { Link } from "@tanstack/react-router";
import { Blocks, ChartLine, Gauge, KeyRound, LayoutDashboard, LogOut, ScrollText, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { ConmutadorTema } from "@/components/panel/tema";
import { Button } from "@/components/ui/button";
import { LogoAtalaya } from "@/components/logo-atalaya";
import { VERSION } from "@/shared/version";
import { cn } from "@/lib/utils";

const ENLACE = cn(
  "flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-barra-texto hover:bg-barra-hover hover:text-white",
  "aria-[current=page]:bg-barra-hover aria-[current=page]:font-medium aria-[current=page]:text-white",
);

/** Etiqueta de grupo: pequeña, en mayúsculas y separada; organiza sin gritar. */
function Grupo({ titulo, children, className }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <nav aria-label={titulo} className={cn("flex flex-col gap-0.5", className)}>
      <p className="px-2.5 pb-1 text-[0.6875rem] font-medium tracking-[0.08em] text-barra-tenue uppercase">{titulo}</p>
      {children}
    </nav>
  );
}

interface Propiedades {
  nombreEspacio?: string;
  saliendo: boolean;
  onSalir: () => void;
  /** Se llama al navegar, para cerrar el menú en móvil. */
  onNavegar?: () => void;
  /** Gestor del espacio: la integración y las secciones de administración solo existen para ellos. */
  esGestor?: boolean;
}

/**
 * Contenido de la barra lateral; el mismo en la columna fija de escritorio y en el menú de móvil. La
 * organización es la de la referencia: marca arriba, grupos con su etiqueta y acciones de cuenta al pie.
 */
export function BarraLateral({ nombreEspacio, saliendo, onSalir, onNavegar, esGestor = true }: Propiedades) {
  return (
    <div className="flex h-full flex-col gap-5 px-2.5 py-4">
      <div className="flex items-center gap-1 px-1">
        <Link
          to="/inicio"
          onClick={onNavegar}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md px-1 text-white"
        >
          <LogoAtalaya sobreOscuro className="text-lg" tamano="grande" />
          <span className="rounded-full border border-barra-hover px-1.5 py-0.5 text-[0.625rem] font-medium text-barra-tenue tabular-nums">
            v{VERSION}
          </span>
        </Link>
        <ConmutadorTema />
      </div>

      <Grupo titulo="Vigilancia">
        <Link to="/inicio" onClick={onNavegar} className={ENLACE}>
          <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
          Inicio
        </Link>
        <Link to="/webs" search={{ buscar: undefined }} onClick={onNavegar} className={ENLACE}>
          <Gauge className="size-4 shrink-0" aria-hidden="true" />
          Webs
        </Link>
      </Grupo>

      {esGestor ? (
        <>
          <Grupo titulo="Ajustes">
            <Link to="/integraciones/crmdev" onClick={onNavegar} className={ENLACE}>
              <Blocks className="size-4 shrink-0" aria-hidden="true" />
              Integraciones
            </Link>
            <Link to="/ajustes/marca" onClick={onNavegar} className={ENLACE}>
              <ScrollText className="size-4 shrink-0" aria-hidden="true" />
              Marca de los informes
            </Link>
            <Link to="/ajustes/resumenes-ia" onClick={onNavegar} className={ENLACE}>
              <Sparkles className="size-4 shrink-0" aria-hidden="true" />
              Resúmenes por IA
            </Link>
            <Link to="/claves-de-api" onClick={onNavegar} className={ENLACE}>
              <KeyRound className="size-4 shrink-0" aria-hidden="true" />
              Claves de API
            </Link>
          </Grupo>
        </>
      ) : (
        <Grupo titulo="Tu trabajo">
          <Link to="/webs" search={{ buscar: undefined }} onClick={onNavegar} className={ENLACE}>
            <ChartLine className="size-4 shrink-0" aria-hidden="true" />
            Mis webs
          </Link>
        </Grupo>
      )}

      <div className="mt-auto flex items-center gap-2 border-t border-barra-hover pt-3">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-barra-hover text-xs font-semibold text-white"
        >
          {(nombreEspacio ?? "A").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-barra-texto" title={nombreEspacio}>
          {nombreEspacio}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="text-barra-texto hover:bg-barra-hover hover:text-white active:bg-barra-hover"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          onClick={onSalir}
          disabled={saliendo}
        >
          <LogOut aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
