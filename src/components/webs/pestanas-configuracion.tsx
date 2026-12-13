import { Link } from "@tanstack/react-router";
import { entradasConfiguracion } from "@/components/panel/navegacion-web";

const PESTANA = "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:bg-hover aria-[current=page]:font-semibold aria-[current=page]:text-texto";

/** Pestañas de «Configuración de la web»: tres pantallas con URL propia que comparten este índice. */
export function PestanasConfiguracion({ webId, gestor }: { webId: string; gestor: boolean }) {
  return (
    <nav aria-label="Configuración de la web" className="mb-6 flex gap-1 overflow-x-auto">
      {/* `to` es una cadena de la tabla de navegación: el tipo de `to` exige la unión literal de rutas, de ahí `as never`. */}
      {entradasConfiguracion({ gestor }).map((e) => (
        <Link key={e.clave} to={e.to as never} params={{ webId } as never} search={(e.search ?? {}) as never} activeOptions={{ includeSearch: true }} className={PESTANA}>
          {e.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
