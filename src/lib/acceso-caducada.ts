import { redirect } from "@tanstack/react-router";
import { esSesionCaducada } from "@/lib/app-error";
import { normalizarVolver } from "@/shared/volver";

/**
 * Único punto donde una sesión caducada en un `beforeLoad` lleva al acceso conservando la URL de retorno.
 * Si el error es otro, lo vuelve a lanzar tal cual.
 */
export function alAccesoSiCaducada(error: unknown, href: string): never {
  if (!esSesionCaducada(error)) throw error;
  throw redirect({ to: "/acceder", search: { volver: normalizarVolver(href), error: undefined } });
}
