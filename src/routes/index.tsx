import { createFileRoute, redirect } from "@tanstack/react-router";
import { getEspacio } from "@/server/ui/ui-functions";

/** La raíz no tiene pantalla: lleva a las webs o, sin sesión, al acceso. */
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const resultado = await getEspacio();
    throw redirect(resultado.ok ? { to: "/webs" } : { to: "/acceder" });
  },
});
