import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { normalizarVolver } from "@/shared/volver";

let avisado = false;

/**
 * Único punto que atiende una sesión caducada (cualquier consulta o mutación que devuelva
 * `sesion_caducada`): limpia lo que hay en caché, avisa una sola vez y lleva al acceso
 * conservando la ruta actual en `volver`. Los borradores de formulario no se tocan.
 */
export function atenderSesionCaducada(
  cliente: QueryClient,
  navegar: (destino: string) => void,
  rutaActual: () => string,
): void {
  if (avisado) return;
  avisado = true;
  cliente.clear();
  const volver = normalizarVolver(rutaActual());
  toast.error("Tu sesión ha caducado. Identifícate de nuevo para seguir donde estabas.", { id: "sesion-caducada" });
  navegar(volver ? `/acceder?volver=${encodeURIComponent(volver)}` : "/acceder");
}

/** Permite volver a avisar tras identificarse de nuevo. */
export function reiniciarAvisoDeSesion(): void {
  avisado = false;
}
