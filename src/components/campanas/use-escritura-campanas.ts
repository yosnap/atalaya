import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { unwrap } from "@/lib/app-error";
import type { ResultadoUi } from "@/shared/ui-contract";

/** Escritura de campañas: avisa del resultado, deja el error junto al campo y refresca las pantallas de campañas y alertas. */
export function useEscrituraCampanas<V>(siteId: string, accion: (valores: V) => Promise<ResultadoUi<unknown>>, exito: string, fallo: string, alTerminar?: () => void) {
  const cliente = useQueryClient();
  const [error, setError] = useState(SIN_ERROR);
  const mutacion = useMutation({
    mutationFn: async (valores: V) => unwrap(await accion(valores)),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async () => {
      toast.success(exito);
      alTerminar?.();
      await Promise.all(["campanas", "alertas"].map((k) => cliente.invalidateQueries({ queryKey: [k, siteId] })));
    },
    onError: (e) => setError(aErrorDeFormulario(e, fallo) ?? SIN_ERROR),
  });
  return { mutacion, error, setError };
}
