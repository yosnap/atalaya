import { Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { Confirmar } from "@/components/alertas/confirmar";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { borrarHiloAsesor } from "@/server/ui/asesor-functions";
import { formatearFecha } from "@/lib/format";
import type { HiloAsesorUi } from "@/shared/asesor-ui";

/** Clave del día en la zona del navegador, para agrupar «Hoy» y «Ayer» sin depender de la UTC. */
function claveLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Etiqueta del grupo de fecha; los hilos llegan del servidor ya ordenados por actividad, más reciente primero. */
function etiquetaGrupo(iso: string, hoy: string, ayer: string): string {
  const clave = claveLocal(new Date(iso));
  if (Number.isNaN(new Date(iso).getTime())) return "Otras";
  if (clave === hoy) return "Hoy";
  if (clave === ayer) return "Ayer";
  return formatearFecha(iso);
}

/** Agrupa los hilos por día conservando el orden del servidor; un hilo cambia de grupo cuando cambia la etiqueta. */
function agruparPorFecha(hilos: HiloAsesorUi[]): { etiqueta: string; hilos: HiloAsesorUi[] }[] {
  const hoy = claveLocal(new Date());
  const ayerFecha = new Date();
  ayerFecha.setDate(ayerFecha.getDate() - 1);
  const ayer = claveLocal(ayerFecha);
  const grupos: { etiqueta: string; hilos: HiloAsesorUi[] }[] = [];
  for (const h of hilos) {
    const etiqueta = etiquetaGrupo(h.actualizado, hoy, ayer);
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.etiqueta === etiqueta) ultimo.hilos.push(h);
    else grupos.push({ etiqueta, hilos: [h] });
  }
  return grupos;
}

/**
 * Barra lateral de conversaciones: título automático, superficie, recuento de mensajes y borrado con confirmación.
 * El hilo abierto va en la URL (`?hilo=`), así que este listado navega como enlaces normales.
 */
export function BarraHilos({ siteId, hilos, sinPermiso, alBorrar }: { siteId: string; hilos: HiloAsesorUi[]; sinPermiso: boolean; alBorrar: (id: string | undefined) => void }) {
  const { mutacion: borrar, error: errorBorrar } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId: string }) => borrarHiloAsesor({ data: valores }),
    "Conversación borrada.",
    "No hemos podido borrar la conversación.",
    () => alBorrar(undefined),
  );

  return (
    <nav aria-label="Conversaciones del asesor" className="flex flex-col gap-2">
      <p className="font-medium">Conversaciones</p>
      {hilos.length === 0 ? (
        <p className="text-sm text-tenue">Todavía no hay ninguna. Haz la primera pregunta.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {agruparPorFecha(hilos).map((grupo) => (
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
                    <span className="block truncate text-sm">{h.titulo}</span>
                    <span className="block text-xs text-tenue">
                      {h.superficie === "plan" ? "Plan" : "Chat"} · {h.mensajes} mensajes
                    </span>
                  </Link>
                  <Confirmar
                    etiqueta=""
                    ariaLabel={`Borrar la conversación ${h.titulo}`}
                    icono={<Trash2 className="size-4" aria-hidden />}
                    titulo="Borrar esta conversación"
                    descripcion="Se borran la pregunta, las respuestas y los planes guardados de esta conversación. No se puede deshacer."
                    accion="Borrar"
                    peligro
                    pendiente={sinPermiso || borrar.isPending}
                    onConfirmar={() => borrar.mutate({ siteId, threadId: h.id })}
                  />
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {errorBorrar.general || errorBorrar.campos.threadId ? (
        <p role="alert" className="text-sm text-error">
          {errorBorrar.general ?? errorBorrar.campos.threadId?.[0]}
        </p>
      ) : null}
    </nav>
  );
}