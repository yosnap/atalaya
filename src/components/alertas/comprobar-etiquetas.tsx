import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { comprobarEtiquetasAhora } from "@/server/ui/alertas-functions";

/**
 * «Comprobar ahora» de las etiquetas: pide una lectura nueva de la comprobación de páginas y de la auditoría de
 * GTM. Los hallazgos se recalculan al leer, así que sin esto un cambio en GTM no se ve hasta la lectura diaria.
 */
export function ComprobarEtiquetasAhora({ siteId, puedeGestionar }: { siteId: string; puedeGestionar: boolean }) {
  const cliente = useQueryClient();
  const comprobar = useMutation({
    mutationFn: async () => unwrap(await comprobarEtiquetasAhora({ data: { siteId } })),
    onSuccess: async (r) => {
      toast.success(
        r.solicitadas.includes("auditoria_gtm")
          ? "Comprobación pedida: se revisarán las etiquetas y la configuración de GTM en unos segundos."
          : "Comprobación pedida: se revisarán las etiquetas de las páginas clave en unos segundos.",
      );
      // Los hallazgos llegan cuando el trabajador termina: se refresca un poco después.
      await new Promise((r) => setTimeout(r, 3000));
      await cliente.invalidateQueries({ queryKey: ["etiquetas", siteId] });
      await cliente.invalidateQueries({ queryKey: ["alertas", siteId] });
    },
    onError: (error) => void aErrorDeFormulario(error, "No hemos podido pedir la comprobación. Inténtalo de nuevo."),
  });
  if (!puedeGestionar) return null;
  return (
    <Button variant="secondary" size="sm" disabled={comprobar.isPending} onClick={() => comprobar.mutate()}>
      <RefreshCw className={comprobar.isPending ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
      {comprobar.isPending ? "Pidiendo…" : "Comprobar ahora"}
    </Button>
  );
}
