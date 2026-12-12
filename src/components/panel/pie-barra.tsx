import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Blocks, KeyRound, LogOut, Settings, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ConmutadorTema } from "@/components/panel/tema";
import { fichaQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

interface Propiedades {
  webId?: string;
  esGestor: boolean;
  nombreEspacio?: string;
  saliendo: boolean;
  onSalir: () => void;
  onNavegar?: () => void;
}

const CONFIG = new Set(["conexiones", "modulos", "colaboradores", "configuracion"]);

const BOTON =
  "inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-barra-texto hover:bg-barra-hover hover:text-white aria-[current=page]:bg-barra-hover aria-[current=page]:text-white disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Envuelve un control de icono con su globo de ayuda. Se ve con el ratón y con el foco del teclado, y Escape lo
 * cierra sin quitar el foco; el nombre accesible lo lleva el propio control (`aria-label`).
 */
function ConAyuda({ texto, columna, children }: { texto: string; columna: number; children: ReactNode }) {
  const [cerrada, setCerrada] = useState(false);
  const lado = columna === 0 ? "left-0" : columna === 2 ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <span
      className="group relative flex justify-center"
      onKeyDown={(e) => {
        if (e.key === "Escape") setCerrada(true);
      }}
      onMouseLeave={() => setCerrada(false)}
      onBlur={() => setCerrada(false)}
    >
      {children}
      <span
        // Texto repetido del aria-label: se acepta que no se pueda pasar el ratón por encima (WCAG 1.4.13).
        role="tooltip"
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-sm bg-white px-2 py-1 text-xs font-medium whitespace-nowrap text-[#101012] shadow group-focus-within:block group-hover:block",
          lado,
          cerrada && "!hidden",
        )}
      >
        {texto}
      </span>
    </span>
  );
}

function EnlaceIcono({ to, params, search, etiqueta, Icono, activa, onNavegar }: { to: string; params?: object; search?: object; etiqueta: string; Icono: LucideIcon; activa: boolean; onNavegar?: () => void }) {
  return (
    <Link to={to as never} params={params as never} search={search as never} onClick={onNavegar} aria-label={etiqueta} aria-current={activa ? "page" : undefined} className={BOTON}>
      <Icono className="size-[1.125rem]" aria-hidden="true" />
    </Link>
  );
}

/**
 * Pie de la barra: una fila de iconos (configuración de la web, integraciones, ajustes, claves, tema y salir), cada
 * uno con nombre accesible y globo de ayuda; el colaborador solo conserva los que le corresponden.
 */
export function PieBarra({ webId, esGestor, nombreEspacio, saliendo, onSalir, onNavegar }: Propiedades) {
  // Si la ficha es ajena o falla, no se ofrece su configuración (comparte clave con la barra de la web).
  const ficha = useQuery({ ...fichaQuery(webId ?? ""), enabled: Boolean(webId) });
  const ruta = useRouterState({ select: (s) => s.location.pathname });
  const enConfiguracion = webId ? CONFIG.has(ruta.split("/").slice(3, 4)[0] ?? "") && ruta.startsWith(`/webs/${webId}/`) : false;
  const controles: Array<{ clave: string; texto: string; nodo: ReactNode }> = [];
  if (esGestor && webId && ficha.isSuccess) {
    controles.push({
      clave: "config",
      texto: "Configuración de la web",
      nodo: <EnlaceIcono to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} etiqueta="Configuración de la web" Icono={SlidersHorizontal} activa={enConfiguracion} onNavegar={onNavegar} />,
    });
  }
  if (esGestor) {
    controles.push(
      { clave: "integraciones", texto: "Integraciones", nodo: <EnlaceIcono to="/integraciones/crmdev" etiqueta="Integraciones" Icono={Blocks} activa={ruta.startsWith("/integraciones/")} onNavegar={onNavegar} /> },
      { clave: "ajustes", texto: "Ajustes del espacio", nodo: <EnlaceIcono to="/ajustes/marca" etiqueta="Ajustes del espacio" Icono={Settings} activa={ruta.startsWith("/ajustes/")} onNavegar={onNavegar} /> },
      { clave: "claves", texto: "Claves de API", nodo: <EnlaceIcono to="/claves-de-api" etiqueta="Claves de API" Icono={KeyRound} activa={ruta.startsWith("/claves-de-api")} onNavegar={onNavegar} /> },
    );
  }
  controles.push(
    { clave: "tema", texto: "Tema", nodo: <ConmutadorTema className="size-11" /> },
    {
      clave: "salir",
      texto: "Cerrar sesión",
      nodo: (
        <button type="button" aria-label="Cerrar sesión" onClick={onSalir} disabled={saliendo} className={BOTON}>
          <LogOut className="size-[1.125rem]" aria-hidden="true" />
        </button>
      ),
    },
  );
  return (
    <div className="mt-auto flex flex-col gap-2 border-t border-barra-hover pt-3">
      <p className="truncate px-2.5 text-sm text-barra-texto" title={nombreEspacio}>
        {nombreEspacio}
      </p>
      <nav aria-label="Configuración, ajustes y cuenta" className="grid grid-cols-3 gap-1">
        {controles.map((c, i) => (
          <ConAyuda key={c.clave} texto={c.texto} columna={i % 3}>
            {c.nodo}
          </ConAyuda>
        ))}
      </nav>
    </div>
  );
}
