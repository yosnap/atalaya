import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AuditoriaDetalle } from "@/components/seo/auditoria-detalle";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { buttonVariants } from "@/components/ui/button";
import { auditoriaDetalleQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId/seo/auditoria/$auditId")({
  head: () => ({ meta: [{ title: "Auditoría · SEO · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId, auditId } = Route.useParams();
  const consulta = useQuery(auditoriaDetalleQuery(webId, auditId));
  return (
    <div className="flex flex-col gap-4">
      <Link to="/webs/$webId/seo/auditoria" params={{ webId }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3 self-start" })}>
        <ArrowLeft aria-hidden="true" />
        Auditorías
      </Link>
      <SeccionSeo consulta={consulta} cargando="Cargando la auditoría" error="No se ha podido cargar la auditoría" hijos={(datos) => <AuditoriaDetalle datos={datos} />} />
    </div>
  );
}