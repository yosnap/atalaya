import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { CATALOGO } from "@/shared/analiticas";
import { ETIQUETA_REGLA, type AlertasUi, type ReglaUi } from "@/shared/alertas-ui";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";
import { cambiarEstadoRegla } from "@/server/ui/alertas-functions";
import { Confirmar } from "./confirmar";

const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

function descripcion(r: ReglaUi): string {
  const metrica = r.source && r.metric ? (CATALOGO[r.source]?.metricas.find((m) => m.metric === r.metric)?.nombre ?? r.metric) : null;
  const fuente = r.source ? (ETIQUETA_FUENTE[r.source] ?? r.source) : null;
  const donde = metrica && fuente ? `${metrica} en ${fuente}` : null;
  if (r.kind === "umbral" && donde && r.threshold !== null) return `${donde}: ${r.operator === "mayor" ? "mayor que" : "menor que"} ${numero.format(r.threshold)}`;
  if (r.kind === "variacion" && donde && r.percent !== null) return `${donde}: ${r.direction === "sube" ? "sube" : "baja"} más de un ${numero.format(r.percent)} % frente a los ${r.windowDays} días anteriores`;
  if (r.kind === "meta") return donde ? `Objetivo de ${donde}` : "Objetivo";
  if (r.kind === "fuente_desfasada") return "Avisa cuando una fuente conectada lleva días sin datos nuevos";
  if (r.kind === "zona_horaria") return "Avisa cuando cambia la zona horaria de la propiedad de GA4";
  return ETIQUETA_REGLA[r.kind] ?? r.kind;
}

const ESTADO: Record<string, string> = { activa: "Activa", pausada: "Pausada", archivada: "Archivada" };

/** Reglas de la web con pausa, reactivación y archivado; las incorporadas no se archivan y las de objetivo se gestionan en Objetivos. */
export function ListaReglas({ siteId, datos }: { siteId: string; datos: AlertasUi }) {
  const cliente = useQueryClient();
  const cambiar = useMutation({
    mutationFn: async (v: { id: string; estado: "activa" | "pausada" | "archivada" }) => unwrap(await cambiarEstadoRegla({ data: { siteId, ...v } })),
    onSuccess: async (_r, v) => {
      toast.success(v.estado === "activa" ? "Regla activada." : v.estado === "pausada" ? "Regla pausada." : "Regla archivada.");
      await cliente.invalidateQueries({ queryKey: ["alertas", siteId] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido cambiar la regla. Inténtalo de nuevo."),
  });
  const puede = datos.puedeGestionar && datos.moduloActivo;
  const reglas = datos.reglas.filter((r) => r.state !== "archivada");
  if (reglas.length === 0) return <p className="mt-3 text-tenue">Todavía no hay reglas.</p>;
  return (
    <ul className="mt-3 divide-y divide-linea rounded-md border border-linea bg-panel">
      {reglas.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div>
            <p className="font-medium">{ETIQUETA_REGLA[r.kind] ?? r.kind}{r.builtin ? " (incorporada)" : ""}</p>
            <p className="text-sm text-tenue">{descripcion(r)}. {ESTADO[r.state] ?? r.state}</p>
          </div>
          {puede && r.kind !== "meta" ? (
            <div className="flex flex-wrap gap-2">
              {r.state === "activa" ? (
                <Button variant="secondary" size="sm" disabled={cambiar.isPending} aria-label={`Pausar la regla: ${descripcion(r)}`} onClick={() => cambiar.mutate({ id: r.id, estado: "pausada" })}>
                  <Pause aria-hidden="true" />
                  Pausar
                </Button>
              ) : (
                <Button variant="secondary" size="sm" disabled={cambiar.isPending} aria-label={`Activar la regla: ${descripcion(r)}`} onClick={() => cambiar.mutate({ id: r.id, estado: "activa" })}>
                  <Play aria-hidden="true" />
                  Activar
                </Button>
              )}
              {r.builtin ? null : (
                <Confirmar
                  etiqueta="Archivar"
                  ariaLabel={`Archivar la regla: ${descripcion(r)}`}
                  icono={<Archive aria-hidden="true" />}
                  titulo="¿Archivar la regla?"
                  descripcion="Dejará de evaluarse. Las alertas que ya generó se conservan."
                  accion="Archivar"
                  pendiente={cambiar.isPending}
                  onConfirmar={() => cambiar.mutate({ id: r.id, estado: "archivada" })}
                />
              )}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
