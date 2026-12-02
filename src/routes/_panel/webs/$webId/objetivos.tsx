import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Archive, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormularioObjetivo } from "@/components/alertas/formulario-objetivo";
import { Seccion } from "@/components/alertas/seccion";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { objetivosQuery } from "@/lib/queries";
import { CATALOGO } from "@/shared/analiticas";
import { ETIQUETA_PERIODO_OBJETIVO } from "@/shared/alertas-ui";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";
import { cambiarEstadoObjetivo } from "@/server/ui/alertas-functions";

export const Route = createFileRoute("/_panel/webs/$webId/objetivos")({
  head: () => ({ meta: [{ title: "Objetivos de la web · Atalaya" }] }),
  component: Objetivos,
});

const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

function Objetivos() {
  const { webId } = Route.useParams();
  const consulta = useQuery(objetivosQuery(webId));
  const cliente = useQueryClient();
  const cambiar = useMutation({
    mutationFn: async (v: { id: string; estado: "activo" | "archivado" }) => unwrap(await cambiarEstadoObjetivo({ data: { siteId: webId, ...v } })),
    onSuccess: async (_r, v) => {
      toast.success(v.estado === "activo" ? "Objetivo reactivado." : "Objetivo archivado.");
      await Promise.all(["objetivos", "alertas", "ficha"].map((k) => cliente.invalidateQueries({ queryKey: [k, webId] })));
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido cambiar el objetivo. Inténtalo de nuevo."),
  });
  return (
    <Seccion
      consulta={consulta}
      cargando="Cargando los objetivos"
      error="No se han podido cargar los objetivos"
      hijos={(d) => {
        const puede = d.puedeGestionar && d.moduloActivo;
        return (
          <>
            <section aria-labelledby="titulo-objetivos">
              <h2 id="titulo-objetivos" className="text-base font-semibold">Objetivos</h2>
              <p className="mt-1 text-tenue">Una meta de una métrica por día, semana o mes. Si no se cumple, aparece como alerta.</p>
              {d.objetivos.length === 0 ? (
                <p className="mt-3 text-tenue">Todavía no hay objetivos.</p>
              ) : (
                <ul className="mt-3 divide-y divide-linea rounded-md border border-linea bg-panel">
                  {d.objetivos.map((o) => {
                    const nombre = CATALOGO[o.source]?.metricas.find((m) => m.metric === o.metric)?.nombre ?? o.metric;
                    const archivado = o.state === "archivado";
                    return (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                        <div>
                          <p className="font-medium">
                            {nombre} <span className="text-tenue">en {ETIQUETA_FUENTE[o.source] ?? o.source}</span>
                          </p>
                          <p className="text-sm text-tenue">
                            {o.direction === "minimo" ? "Como mínimo" : "Como máximo"} <span className="font-mono">{numero.format(o.target)}</span> ({o.aggregation === "suma" ? "suma" : "media"} {ETIQUETA_PERIODO_OBJETIVO[o.period]})
                            {archivado ? ". Archivado" : ""}
                          </p>
                        </div>
                        {puede ? (
                          archivado ? (
                            <Button variant="secondary" size="sm" aria-label={`Reactivar el objetivo de ${nombre}`} disabled={cambiar.isPending} onClick={() => cambiar.mutate({ id: o.id, estado: "activo" })}>
                              <RotateCcw aria-hidden="true" />
                              Reactivar
                            </Button>
                          ) : (
                            <Confirmar
                              etiqueta="Archivar"
                              ariaLabel={`Archivar el objetivo de ${nombre}`}
                              icono={<Archive aria-hidden="true" />}
                              titulo="¿Archivar el objetivo?"
                              descripcion="Dejará de evaluarse y su regla de alerta se archiva con él. Puedes reactivarlo después."
                              accion="Archivar"
                              pendiente={cambiar.isPending}
                              onConfirmar={() => cambiar.mutate({ id: o.id, estado: "archivado" })}
                            />
                          )
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            {puede ? (
              <section aria-labelledby="titulo-nuevo-objetivo">
                <h2 id="titulo-nuevo-objetivo" className="mb-3 text-base font-semibold">Nuevo objetivo</h2>
                <FormularioObjetivo siteId={webId} />
              </section>
            ) : null}
          </>
        );
      }}
    />
  );
}
