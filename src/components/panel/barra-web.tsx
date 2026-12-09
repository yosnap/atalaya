import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorPanelBarra } from "@/components/panel/error-panel-barra";
import { ENLACE, ROTULO } from "@/components/panel/estilos-barra";
import { entradasWeb } from "@/components/panel/navegacion-web";
import { Skeleton } from "@/components/ui/skeleton";
import { fichaQuery, modulosWebQuery } from "@/lib/queries";

/**
 * Cuadros de mando de la web activa. Solo se pinta con la ficha cargada: mientras carga hay un esqueleto y, si la
 * web es ajena o falla, no se ofrece ninguna entrada (así no hay entradas de otra web ni parpadeo de permisos).
 */
export function BarraWeb({ webId, onNavegar }: { webId: string; onNavegar?: () => void }) {
  const ficha = useQuery(fichaQuery(webId));
  const modulos = useQuery(modulosWebQuery(webId));
  if (ficha.isError) return <ErrorPanelBarra />;
  if (!ficha.isSuccess) {
    return <Skeleton role="status" aria-label="Cargando las secciones de la web" className="h-40 w-full bg-barra-hover" />;
  }
  // `null` mientras cargan los módulos o si la lectura falla: entonces se muestra todo, como siempre.
  const activos = modulos.data ? new Set(modulos.data.modulos.filter((m) => m.activo).map((m) => m.modulo)) : null;
  const grupos = entradasWeb({ gestor: ficha.data.puedeGestionar === true, permisos: ficha.data.permisos ?? [], activos });
  return (
    <nav aria-label="Secciones de la web" className="flex flex-col gap-4">
      {grupos.map((grupo) => (
        <div key={grupo.clave} className="flex flex-col gap-0.5">
          {grupo.titulo ? <h2 className={ROTULO}>{grupo.titulo}</h2> : null}
          <ul className="flex flex-col gap-0.5">
            {grupo.entradas.map((entrada) => (
              <li key={entrada.clave}>
                {/* `to` viene del módulo de navegación (rutas tipadas del árbol); los search son opcionales en ejecución. */}
                <Link
                  to={entrada.to as never}
                  params={{ webId } as never}
                  search={{} as never}
                  activeOptions={{ exact: entrada.exacta === true }}
                  onClick={onNavegar}
                  className={ENLACE}
                >
                  {entrada.etiqueta}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
