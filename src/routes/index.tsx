import { createFileRoute, redirect } from "@tanstack/react-router";
import { getEspacio } from "@/server/ui/ui-functions";
import { DESTINO_POR_DEFECTO } from "@/shared/volver";

/** La raíz no tiene pantalla: lleva a la portada o, sin sesión, al acceso conservando el destino. */
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const resultado = await getEspacio();
    // Sin sesión se conserva el destino (2.3): al identificarse se vuelve al inicio, no a la raíz.
    if (!resultado.ok) throw redirect({ to: "/acceder", search: { volver: DESTINO_POR_DEFECTO, error: undefined } });
    throw redirect({ to: "/inicio" });
  },
});
