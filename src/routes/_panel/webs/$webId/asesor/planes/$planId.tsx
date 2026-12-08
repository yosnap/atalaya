import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ClipboardCopy, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import { MarkdownAsesor } from "@/components/asesor/markdown";
import { ErrorPanel } from "@/components/error-panel";
import { Tarjeta } from "@/components/panel/tarjeta";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { planAsesorQuery } from "@/lib/queries";

/**
 * Página propia de un plan del asesor (regla 2.14): URL que se puede guardar y compartir dentro del panel,
 * funciona con atrás y adelante y pinta el plan con formato real, nunca HTML inyectado.
 */
export const Route = createFileRoute("/_panel/webs/$webId/asesor/planes/$planId")({
  head: () => ({ meta: [{ title: "Plan del asesor · Atalaya" }] }),
  component: Plan,
});

function Plan() {
  const { webId, planId } = Route.useParams();
  const consulta = useQuery(planAsesorQuery(webId, planId));

  const copiarEnlace = async () => {
    const url = `${globalThis.location.origin}/webs/${webId}/asesor/planes/${planId}`;
    try {
      await globalThis.navigator.clipboard.writeText(url);
      toast.success("Enlace del plan copiado.");
    } catch {
      toast.error("El navegador no ha dejado copiar. Copia la dirección desde la barra del navegador.");
    }
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Link to="/webs/$webId/asesor" params={{ webId }} search={{ hilo: undefined }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3 self-start" })}>
        <ArrowLeft aria-hidden="true" />
        Volver al asesor
      </Link>

      {consulta.isPending ? (
        <div role="status">
          <span className="sr-only">Cargando el plan</span>
          <Skeleton className="h-40 w-full" />
        </div>
      ) : consulta.isError ? (
        <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido abrir el plan" />
      ) : (
        <Tarjeta
          titulo="Plan SEO"
          detalle={`${consulta.data.web.name} · guardado el ${formatearFechaHora(consulta.data.plan.fecha)}`}
          accion={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copiarEnlace()}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <ClipboardCopy className="size-4" aria-hidden="true" />
                Copiar enlace
              </button>
              {consulta.data.puedeSeguir ? (
                <Link
                  to="/webs/$webId/asesor"
                  params={{ webId }}
                  search={{ hilo: consulta.data.plan.threadId }}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <MessageSquarePlus className="size-4" aria-hidden="true" />
                  Seguir en el chat
                </Link>
              ) : null}
            </div>
          }
        >
          <article className="p-4">
            <MarkdownAsesor texto={consulta.data.plan.contenido} />
          </article>
        </Tarjeta>
      )}
    </div>
  );
}
