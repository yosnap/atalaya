import { Link } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoAtalaya } from "@/components/logo-atalaya";
import { cn } from "@/lib/utils";

const ENLACE = cn(
  "flex min-h-11 items-center rounded-md px-3 text-barra-texto hover:bg-barra-hover hover:text-white",
  "aria-[current=page]:bg-activo aria-[current=page]:font-medium aria-[current=page]:text-activo-texto",
);

interface Propiedades {
  nombreEspacio?: string;
  saliendo: boolean;
  onSalir: () => void;
  /** Se llama al navegar, para cerrar el menú en móvil. */
  onNavegar?: () => void;
  /** Gestor del espacio: la integración y las secciones de administración solo existen para ellos. */
  esGestor?: boolean;
}

/** Contenido de la barra lateral; el mismo en la columna fija de escritorio y en el menú de móvil. */
export function BarraLateral({ nombreEspacio, saliendo, onSalir, onNavegar, esGestor = true }: Propiedades) {
  return (
    <div className="flex h-full flex-col px-3 py-5">
      <Link to="/inicio" onClick={onNavegar} className="mb-5 flex min-h-11 items-center px-3 text-lg font-semibold text-white">
        <LogoAtalaya sobreOscuro />
      </Link>
      <nav aria-label="Principal" className="flex flex-col gap-0.5">
        <Link to="/inicio" onClick={onNavegar} className={ENLACE}>
          Inicio
        </Link>
        <Link to="/webs" search={{ buscar: undefined }} onClick={onNavegar} className={ENLACE}>
          Webs
        </Link>
        {esGestor ? (
          <Link to="/integraciones/crmdev" onClick={onNavegar} className={ENLACE}>
            Integraciones
          </Link>
        ) : null}
      </nav>
      {esGestor ? (
        <nav aria-label="Administración" className="mt-auto flex flex-col gap-0.5">
          <Link to="/ajustes/marca" onClick={onNavegar} className={ENLACE}>
            Marca de los informes
          </Link>
          <Link to="/ajustes/resumenes-ia" onClick={onNavegar} className={ENLACE}>
            Resúmenes por IA
          </Link>
          <Link to="/claves-de-api" onClick={onNavegar} className={ENLACE}>
            Claves de API
          </Link>
        </nav>
      ) : null}
      <div className="mt-4 flex items-center gap-1 border-t border-barra-hover pt-3">
        <span className="min-w-0 flex-1 truncate px-3 text-sm" title={nombreEspacio}>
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
