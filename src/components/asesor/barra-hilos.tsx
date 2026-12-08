import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ClipboardList, MessageSquare, MoreVertical, Pin, PinOff, Trash2 } from "lucide-react";
import { Confirmar } from "@/components/alertas/confirmar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { borrarHiloAsesor, fijarHiloAsesorFn } from "@/server/ui/asesor-functions";
import { formatearFecha } from "@/lib/format";
import type { HiloAsesorUi } from "@/shared/asesor-ui";

/** Clave del día en la zona del navegador, para agrupar «Hoy» y «Ayer» sin depender de la UTC. */
function claveLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Etiqueta del grupo de fecha; los hilos llegan del servidor ya ordenados (fijadas primero, luego actividad). */
function etiquetaGrupo(h: HiloAsesorUi, hoy: string, ayer: string): string {
  if (h.fijado) return "Fijadas";
  const fecha = new Date(h.actualizado);
  if (Number.isNaN(fecha.getTime())) return "Otras";
  const clave = claveLocal(fecha);
  if (clave === hoy) return "Hoy";
  if (clave === ayer) return "Ayer";
  return formatearFecha(h.actualizado);
}

/** Agrupa los hilos por su etiqueta conservando el orden del servidor; un hilo cambia de grupo cuando cambia la etiqueta. */
function agruparPorEtiqueta(hilos: HiloAsesorUi[]): { etiqueta: string; hilos: HiloAsesorUi[] }[] {
  const hoy = claveLocal(new Date());
  const ayerFecha = new Date();
  ayerFecha.setDate(ayerFecha.getDate() - 1);
  const ayer = claveLocal(ayerFecha);
  const grupos: { etiqueta: string; hilos: HiloAsesorUi[] }[] = [];
  for (const h of hilos) {
    const etiqueta = etiquetaGrupo(h, hoy, ayer);
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.etiqueta === etiqueta) ultimo.hilos.push(h);
    else grupos.push({ etiqueta, hilos: [h] });
  }
  return grupos;
}

const claseItemMenu =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco";

/** Menú de una conversación: fijar o soltar, y borrar con confirmación. El icono de basura suelto molesta; esto se aprende una vez. */
function MenuHilo({ h, siteId, sinPermiso, alBorrar }: { h: HiloAsesorUi; siteId: string; sinPermiso: boolean; alBorrar: (id: string | undefined) => void }) {
  const [menu, setMenu] = useState(false);
  const { mutacion: fijar } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId: string; fijar: boolean }) => fijarHiloAsesorFn({ data: valores }),
    h.fijado ? "Conversación soltada de fijadas." : "Conversación fijada.",
    "No hemos podido cambiar el fijado.",
  );
  const { mutacion: borrar, error: errorBorrar } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId: string }) => borrarHiloAsesor({ data: valores }),
    "Conversación borrada.",
    "No hemos podido borrar la conversación.",
    () => {
      setMenu(false);
      alBorrar(undefined);
    },
  );

  return (
    <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger
        aria-label={`Opciones de la conversación ${h.titulo}`}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco"
      >
        <MoreVertical className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-56 flex-col gap-1 p-1.5">
        <button type="button" className={claseItemMenu} disabled={sinPermiso || fijar.isPending} onClick={() => fijar.mutate({ siteId, threadId: h.id, fijar: !h.fijado })}>
          {h.fijado ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
          {h.fijado ? "Quitar de fijadas" : "Fijar conversación"}
        </button>
        <div className="mx-2 border-t border-linea" aria-hidden="true" />
        <Confirmar
          etiqueta="Borrar conversación"
          icono={<Trash2 className="size-4" aria-hidden />}
          titulo="Borrar esta conversación"
          descripcion="Se borran la pregunta, las respuestas y los planes guardados de esta conversación. No se puede deshacer."
          accion="Borrar"
          peligro
          claseBoton={`${claseItemMenu} border-transparent bg-transparent hover:bg-error/10`}
          pendiente={sinPermiso || borrar.isPending}
          onConfirmar={() => borrar.mutate({ siteId, threadId: h.id })}
        />
        {errorBorrar.general || errorBorrar.campos.threadId ? (
          <p role="alert" className="px-2 pb-1 text-sm text-error">
            {errorBorrar.general ?? errorBorrar.campos.threadId?.[0]}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Barra lateral de conversaciones: título automático, icono que distingue chat de plan, fijar y borrado desde el
 * menú de cada hilo. El hilo abierto va en la URL (`?hilo=`), así que este listado navega como enlaces normales.
 */
export function BarraHilos({ siteId, hilos, sinPermiso, alBorrar }: { siteId: string; hilos: HiloAsesorUi[]; sinPermiso: boolean; alBorrar: (id: string | undefined) => void }) {
  return (
    <nav aria-label="Conversaciones del asesor" className="flex flex-col gap-2">
      <p className="font-medium">Conversaciones</p>
      {hilos.length === 0 ? (
        <p className="text-sm text-tenue">Todavía no hay ninguna. Haz la primera pregunta.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {agruparPorEtiqueta(hilos).map((grupo) => (
            <li key={grupo.etiqueta} className="flex flex-col gap-1">
              <p className="px-3 pt-2 text-xs font-medium uppercase tracking-wide text-tenue">{grupo.etiqueta}</p>
              {grupo.hilos.map((h) => (
                <span key={h.id} className="flex min-w-0 items-center gap-1">
                  <Link
                    to="/webs/$webId/asesor"
                    params={{ webId: siteId }}
                    search={{ hilo: h.id }}
                    className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-md px-3 py-2 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco aria-[current=page]:bg-hover"
                    activeOptions={{ exact: true }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {h.superficie === "plan" ? (
                        <ClipboardList className="size-4 shrink-0 text-tenue" aria-hidden />
                      ) : (
                        <MessageSquare className="size-4 shrink-0 text-tenue" aria-hidden />
                      )}
                      <span className="truncate text-sm">{h.titulo}</span>
                    </span>
                    <span className="block pl-6 text-xs text-tenue">
                      {h.superficie === "plan" ? "Plan" : "Chat"} · {h.mensajes} mensajes
                    </span>
                  </Link>
                  <MenuHilo h={h} siteId={siteId} sinPermiso={sinPermiso} alBorrar={alBorrar} />
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}