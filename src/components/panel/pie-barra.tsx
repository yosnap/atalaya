import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Blocks, KeyRound, LogOut, Settings, SlidersHorizontal } from "lucide-react";
import { ENLACE } from "@/components/panel/estilos-barra";
import { ConmutadorTema } from "@/components/panel/tema";
import { Button } from "@/components/ui/button";
import { fichaQuery } from "@/lib/queries";

interface Propiedades {
  webId?: string;
  esGestor: boolean;
  nombreEspacio?: string;
  saliendo: boolean;
  onSalir: () => void;
  onNavegar?: () => void;
}

const CONFIG = new Set(["conexiones", "modulos", "colaboradores"]);

/** `aria-current` por prefijo para las entradas que agrupan varias pantallas (el `Link` solo marca su destino). */
const actual = (activa: boolean) => (activa ? ("page" as const) : undefined);

/** Pie de la barra: configuración, integraciones y ajustes (solo gestor), y la fila de usuario con tema y salir. */
export function PieBarra({ webId, esGestor, nombreEspacio, saliendo, onSalir, onNavegar }: Propiedades) {
  // Si la ficha es ajena o falla, no se ofrece su configuración (comparte clave con la barra de la web).
  const ficha = useQuery({ ...fichaQuery(webId ?? ""), enabled: Boolean(webId) });
  const fichaOk = ficha.isSuccess;
  const ruta = useRouterState({ select: (s) => s.location.pathname });
  const configuracion = webId ? CONFIG.has(ruta.split("/").slice(3, 4)[0] ?? "") && ruta.startsWith(`/webs/${webId}/`) : false;
  return (
    <div className="mt-auto flex flex-col gap-3 border-t border-barra-hover pt-3">
      {esGestor ? (
        <nav aria-label="Configuración y ajustes" className="flex flex-col gap-0.5">
          {webId && fichaOk ? (
            <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} onClick={onNavegar} aria-current={actual(configuracion)} className={ENLACE}>
              <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
              Configuración de la web
            </Link>
          ) : null}
          <Link to="/integraciones/crmdev" onClick={onNavegar} className={ENLACE}>
            <Blocks className="size-4 shrink-0" aria-hidden="true" />
            Integraciones
          </Link>
          <Link to="/ajustes/marca" onClick={onNavegar} aria-current={actual(ruta.startsWith("/ajustes/"))} className={ENLACE}>
            <Settings className="size-4 shrink-0" aria-hidden="true" />
            Ajustes del espacio
          </Link>
          <Link to="/claves-de-api" onClick={onNavegar} className={ENLACE}>
            <KeyRound className="size-4 shrink-0" aria-hidden="true" />
            Claves de API
          </Link>
        </nav>
      ) : null}
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-barra-hover text-xs font-semibold text-white">
          {(nombreEspacio ?? "A").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-barra-texto" title={nombreEspacio}>
          {nombreEspacio}
        </span>
        <ConmutadorTema />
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
