import { createFileRoute } from "@tanstack/react-router";
import { ModulosWeb } from "@/components/modulos/modulos-web";

export const Route = createFileRoute("/_panel/webs/$webId/modulos")({
  head: () => ({ meta: [{ title: "Módulos · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  return <ModulosWeb siteId={webId} />;
}
