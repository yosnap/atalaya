import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { unwrap } from "@/lib/app-error";
import type { ResultadoUi } from "@/shared/ui-contract";

/** Escritura SEO: avisa del resultado, deja el error junto al campo y refresca las pantallas SEO de la web. */
export function useEscrituraSeo<V, R>(siteId: string | null, accion: (valores: V) => Promise<ResultadoUi<R>>, exito: string | ((r: R) => string), fallo: string, alTerminar?: (r: R) => void) {
  const cliente = useQueryClient();
  const [error, setError] = useState(SIN_ERROR);
  const mutacion = useMutation({
    mutationFn: async (valores: V) => unwrap(await accion(valores)),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async (r) => {
      toast.success(typeof exito === "function" ? exito(r) : exito);
      alTerminar?.(r);
      await cliente.invalidateQueries({ queryKey: siteId ? ["seo", siteId] : ["seo-cuenta"] });
    },
    onError: (e) => setError(aErrorDeFormulario(e, fallo) ?? SIN_ERROR),
  });
  return { mutacion, error, setError };
}
