import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { unwrap } from "@/lib/app-error";
import type { ResultadoUi } from "@/shared/ui-contract";
import { aErrorDeFormulario, type ErrorDeFormulario } from "@/components/conexiones/errores";

export const SIN_ERROR: ErrorDeFormulario = { campos: {}, general: undefined };

/**
 * Escritura de la sección de alertas: llama a la acción del servidor, avisa del resultado y refresca
 * lo que depende de ella. Los errores por campo vuelven junto al campo y no se pierde lo escrito.
 */
export function useEscritura<V>(siteId: string, accion: (valores: V) => Promise<ResultadoUi<unknown>>, exito: string, fallo: string, alTerminar?: () => void) {
  const cliente = useQueryClient();
  const [error, setError] = useState(SIN_ERROR);
  const mutacion = useMutation({
    mutationFn: async (valores: V) => unwrap(await accion(valores)),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async () => {
      toast.success(exito);
      alTerminar?.();
      await Promise.all(["ficha", "analiticas", "alertas", "objetivos", "anotaciones"].map((k) => cliente.invalidateQueries({ queryKey: [k, siteId] })));
      await cliente.invalidateQueries({ queryKey: ["webs"] });
    },
    onError: (e) => setError(aErrorDeFormulario(e, fallo) ?? SIN_ERROR),
  });
  return { mutacion, error, setError };
}
