import { Link } from "@tanstack/react-router";
import { ClipboardCopy, ExternalLink, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatearFechaHora } from "@/lib/format";
import type { PlanAsesorUi } from "@/shared/asesor-ui";
import { MarkdownAsesor, extractoTexto } from "@/components/asesor/markdown";

/** Sección de planes guardados: cada plan se despliega para leerlo, abrirlo en su página, copiarlo o seguirlo en el chat. */
export function PlanesGuardados({
  siteId,
  planes,
  sinPermiso,
  chatActivo,
  siguiendoPendiente,
  alSeguir,
}: {
  siteId: string;
  planes: PlanAsesorUi[];
  sinPermiso: boolean;
  chatActivo: boolean;
  siguiendoPendiente: boolean;
  alSeguir: (planId: string) => void;
}) {
  if (planes.length === 0) return null;
  return (
    <section aria-label="Planes guardados" className="flex flex-col gap-2">
      <p className="font-medium">Planes guardados</p>
      <ul className="flex flex-col gap-2">
        {planes.map((p) => (
          <li key={p.id} className="rounded-md border border-linea">
            <details>
              <summary className="cursor-pointer px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco">
                <span className="text-sm leading-snug line-clamp-2">{extractoTexto(p.extracto)}</span>
                <span className="block text-xs text-tenue">{formatearFechaHora(p.fecha)}</span>
              </summary>
              <div className="flex flex-col gap-2 px-3 pb-3">
                <MarkdownAsesor texto={p.contenido} />
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/webs/$webId/asesor/planes/$planId"
                    params={{ webId: siteId, planId: p.id }}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    <ExternalLink className="size-4" aria-hidden />
                    Abrir el plan
                  </Link>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void globalThis.navigator.clipboard
                        .writeText(p.contenido)
                        .then(() => toast.success("Plan copiado al portapapeles."))
                        .catch(() => toast.error("No se ha podido copiar. Selecciona el texto y cópialo a mano."));
                    }}
                  >
                    <ClipboardCopy className="size-4" aria-hidden />
                    Copiar
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={sinPermiso || !chatActivo || siguiendoPendiente}
                    onClick={() => alSeguir(p.id)}
                  >
                    <MessageSquarePlus className="size-4" aria-hidden />
                    Seguir en el chat
                  </Button>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}