import { Link } from "@tanstack/react-router";
import { BarraEspacio } from "@/components/panel/barra-espacio";
import { BarraWeb } from "@/components/panel/barra-web";
import { PieBarra } from "@/components/panel/pie-barra";
import { LogoAtalaya } from "@/components/logo-atalaya";
import { VERSION } from "@/shared/version";

interface Propiedades {
  nombreEspacio?: string;
  saliendo: boolean;
  onSalir: () => void;
  /** Se llama al navegar, para cerrar el menú en móvil. */
  onNavegar?: () => void;
  /** Gestor del espacio: la integración y las secciones de administración solo existen para ellos. */
  esGestor?: boolean;
  /** Web activa (parámetro de la URL): con ella la barra muestra los cuadros de mando de esa web. */
  webId?: string;
}

/**
 * Contenido de la barra lateral; el mismo en la columna fija de escritorio y en el menú de móvil: marca arriba,
 * navegación del espacio, cuadros de mando de la web activa (zona con scroll) y el pie fijo.
 */
export function BarraLateral({ nombreEspacio, saliendo, onSalir, onNavegar, esGestor = true, webId }: Propiedades) {
  return (
    <div className="flex h-full flex-col gap-4 px-2.5 py-4">
      <Link to="/inicio" onClick={onNavegar} className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-white">
        <LogoAtalaya sobreOscuro className="text-lg" tamano="grande" />
        <span className="rounded-full border border-barra-hover px-1.5 py-0.5 text-[0.625rem] font-medium text-barra-tenue tabular-nums">v{VERSION}</span>
      </Link>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
        <BarraEspacio onNavegar={onNavegar} />
        {webId ? <BarraWeb webId={webId} onNavegar={onNavegar} /> : null}
      </div>
      <PieBarra webId={webId} esGestor={esGestor} nombreEspacio={nombreEspacio} saliendo={saliendo} onSalir={onSalir} onNavegar={onNavegar} />
    </div>
  );
}
