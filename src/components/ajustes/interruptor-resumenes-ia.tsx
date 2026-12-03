import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { unwrap } from "@/lib/app-error";
import { resumenesIaQuery } from "@/lib/queries";
import { guardarResumenesIa } from "@/server/ui/resumenes-ia-functions";

/** Interruptor de los resúmenes por IA del espacio. Solo los gestores pueden cambiarlo. */
export function InterruptorResumenesIa() {
  const consulta = useQuery(resumenesIaQuery());
  const cliente = useQueryClient();
  const mutacion = useMutation({
    mutationFn: async (activo: boolean) => unwrap(await guardarResumenesIa({ data: { activo } })),
    onSuccess: async (r) => {
      toast.success(r.activo ? "Resúmenes por IA activados." : "Resúmenes por IA desactivados.");
      await cliente.invalidateQueries({ queryKey: ["resumenes-ia"] });
    },
    onError: () => toast.error("No hemos podido guardar el cambio. Inténtalo de nuevo."),
  });

  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando el ajuste</span>
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el ajuste" />;
  const { activo, puedeGestionar } = consulta.data;
  return (
    <div className="flex max-w-xl flex-col gap-4">
      {puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver este ajuste, pero solo el propietario y los administradores pueden cambiarlo.</InlineNotice>}
      <label className={`flex min-h-11 items-start gap-3 ${puedeGestionar ? "cursor-pointer" : "cursor-not-allowed"}`}>
        <Checkbox
          checked={activo}
          disabled={!puedeGestionar || mutacion.isPending}
          onCheckedChange={(valor) => mutacion.mutate(valor === true)}
          aria-describedby="resumenes-ia-ayuda"
          className="mt-0.5"
        />
        <span className="flex flex-col gap-1">
          <span className="font-medium">Generar resúmenes con IA en los informes</span>
          <span id="resumenes-ia-ayuda" className="text-tenue">
            Si lo desactivas, Atalaya no envía ningún dato del espacio al proveedor de IA y los informes salen sin resumen redactado.
          </span>
        </span>
      </label>
    </div>
  );
}
