import { Link } from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";
import { ENLACE } from "@/components/panel/estilos-barra";

/** Navegación del espacio: lo que hay fuera de una web. Ajustes e integraciones viven en el pie. */
export function BarraEspacio({ onNavegar }: { onNavegar?: () => void }) {
  return (
    <nav aria-label="Navegación del espacio" className="flex flex-col gap-0.5">
      <Link to="/inicio" onClick={onNavegar} className={ENLACE}>
        <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
        Inicio
      </Link>
    </nav>
  );
}
