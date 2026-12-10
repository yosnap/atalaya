import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { alAccesoSiCaducada } from "@/lib/acceso-caducada";
import { unwrap } from "@/lib/app-error";
import { espacioQuery } from "@/lib/queries";
import { getWebInicial } from "@/server/ui/ultima-web-functions";

/**
 * Portada: abre la última web abierta (o la primera accesible). La URL de destino es la de la propia web, de modo
 * que su Resumen, su barra lateral y los permisos de colaborador son exactamente los de siempre. Sin ninguna web
 * accesible se queda aquí y explica cómo empezar.
 */
export const Route = createFileRoute("/_panel/")({
  validateSearch: (entrada: Record<string, unknown>): { google?: string } => ({
    google: typeof entrada.google === "string" ? entrada.google : undefined,
  }),
  beforeLoad: async ({ search, location }) => {
    let webId: string | null = null;
    try {
      ({ webId } = unwrap(await getWebInicial()));
    } catch (error) {
      alAccesoSiCaducada(error, location.href);
    }
    if (!webId) return;
    // El resultado de conectar Google (`?google=`) lo enseña la pantalla de conexiones: no se pierde al redirigir.
    if (search.google) throw redirect({ to: "/webs/$webId/conexiones", params: { webId }, search: { google: search.google as never } });
    throw redirect({ to: "/webs/$webId", params: { webId }, search: { fuente: undefined } });
  },
  head: () => ({ meta: [{ title: "Atalaya" }] }),
  component: SinWebs,
});

function SinWebs() {
  const { data: espacio } = useQuery(espacioQuery());
  const gestor = espacio?.esGestor ?? false;
  return (
    <div className="mx-auto max-w-xl tarjeta p-8 text-center">
      <h1 className="text-2xl leading-tight font-semibold">{gestor ? "Todavía no hay webs" : "No tienes ninguna web asignada"}</h1>
      <p className="mt-2 text-tenue">
        {gestor
          ? "Añade la primera web y aquí aparecerá lo que cambie cada día."
          : "Un administrador del espacio debe invitarte a colaborar en una web. Cuando lo haga, se abrirá aquí."}
      </p>
      {gestor ? (
        <Link to="/webs/nueva" search={{ cliente: undefined, proyecto: undefined }} className={buttonVariants({ variant: "primary", className: "mt-5" })}>
          <Plus aria-hidden="true" />
          Añadir web
        </Link>
      ) : null}
    </div>
  );
}
