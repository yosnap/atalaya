import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Archive } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormularioAnotacion } from "@/components/alertas/formulario-anotacion";
import { Seccion } from "@/components/alertas/seccion";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { unwrap } from "@/lib/app-error";
import { formatearFecha } from "@/lib/format";
import { anotacionesQuery } from "@/lib/queries";
import { archivarAnotacion } from "@/server/ui/alertas-functions";

export const Route = createFileRoute("/_panel/webs/$webId/anotaciones")({
  head: () => ({ meta: [{ title: "Anotaciones de la web · Atalaya" }] }),
  component: Anotaciones,
});

function Anotaciones() {
  const { webId } = Route.useParams();
  const consulta = useQuery(anotacionesQuery(webId));
  const cliente = useQueryClient();
  const archivar = useMutation({
    mutationFn: async (id: string) => unwrap(await archivarAnotacion({ data: { siteId: webId, id } })),
    onSuccess: async () => {
      toast.success("Anotación archivada.");
      await Promise.all(["anotaciones", "analiticas"].map((k) => cliente.invalidateQueries({ queryKey: [k, webId] })));
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido archivar la anotación. Inténtalo de nuevo."),
  });
  return (
    <Seccion
      consulta={consulta}
      cargando="Cargando las anotaciones"
      error="No se han podido cargar las anotaciones"
      hijos={(d) => (
        <>
          <section aria-labelledby="titulo-anotaciones">
            <h2 id="titulo-anotaciones" className="text-base font-semibold">Anotaciones</h2>
            <p className="mt-1 text-tenue">Cada anotación marca un día en las gráficas de Analíticas, por ejemplo un cambio en la web o una campaña.</p>
            {d.anotaciones.length === 0 ? (
              <p className="mt-3 text-tenue">Todavía no hay anotaciones.</p>
            ) : (
              <ul className="mt-3 divide-y divide-linea rounded-md border border-linea bg-panel">
                {d.anotaciones.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div>
                      <p className="font-mono text-sm text-tenue">{formatearFecha(a.date, "UTC")}</p>
                      <p>{a.text}</p>
                    </div>
                    {d.puedeGestionar && d.moduloActivo ? (
                      <Confirmar
                        etiqueta="Archivar"
                        ariaLabel={`Archivar la anotación del ${formatearFecha(a.date, "UTC")}`}
                        icono={<Archive aria-hidden="true" />}
                        titulo="¿Archivar la anotación?"
                        descripcion="Dejará de verse en las gráficas. No se borra."
                        accion="Archivar"
                        pendiente={archivar.isPending}
                        onConfirmar={() => archivar.mutate(a.id)}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {d.puedeGestionar && d.moduloActivo ? (
            <section aria-labelledby="titulo-nueva-anotacion">
              <h2 id="titulo-nueva-anotacion" className="mb-3 text-base font-semibold">Nueva anotación</h2>
              <FormularioAnotacion siteId={webId} />
            </section>
          ) : null}
        </>
      )}
    />
  );
}
