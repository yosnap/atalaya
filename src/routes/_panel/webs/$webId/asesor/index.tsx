import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Asesor } from "@/components/seo/asesor";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { asesorQuery } from "@/lib/queries";

/** El hilo abierto va en la URL: se puede compartir y sobrevive a atrás y adelante. */
const busqueda = z.object({ hilo: z.uuid().optional() });

/**
 * Asesor de la web, fuera de la sección SEO: es la única superficie que también usan los colaboradores (con el
 * permiso `asesor`), y su URL no debe depender del módulo SEO ni de sus pestañas.
 */
export const Route = createFileRoute("/_panel/webs/$webId/asesor/")({
  validateSearch: (entrada: Record<string, unknown>) => busqueda.parse(entrada),
  head: () => ({ meta: [{ title: "Asesor · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { hilo } = Route.useSearch();
  const navegar = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(asesorQuery(webId, hilo));
  return (
    <SeccionSeo consulta={consulta} cargando="Cargando el asesor" error="No se ha podido cargar el asesor" hijos={(datos) => (
      <Asesor siteId={webId} datos={datos} hiloAbierto={(id) => void navegar({ search: { hilo: id }, replace: true })} />
    )} />
  );
}