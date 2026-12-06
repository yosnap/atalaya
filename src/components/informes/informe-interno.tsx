import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { informeInternoQuery } from "@/lib/queries";
import { formatearEntero } from "@/components/seo/formato";

const dia = (d: string) => d.split("-").reverse().join("/");

/**
 * Informe interno: las cifras del periodo y el plan de acciones (técnico y contenido) para saber qué hacer
 * después de cada informe. Vive solo en el panel; el enlace público no lo sirve.
 */
export function InformeInterno({ siteId, reportId }: { siteId: string; reportId: string }) {
  const consulta = useQuery(informeInternoQuery(siteId, reportId));
  const [pestana, setPestana] = useState<"tecnico" | "contenido">("tecnico");
  const copiar = useMutation({
    mutationFn: async (texto: string) => {
      await navigator.clipboard.writeText(texto);
    },
    onSuccess: () => toast.success("Informe interno copiado al portapapeles."),
    onError: (error) => {
      console.error("No se pudo copiar el informe interno", error);
      toast.error("No se ha podido copiar porque el navegador bloqueó el portapapeles; descárgalo en .md.");
    },
  });

  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Preparando el informe interno</span>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (consulta.isError) {
    return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido preparar el informe interno" />;
  }

  const { kpis, rango, plan, seoActivo, informe, web } = consulta.data;
  const documento = pestana === "tecnico" ? plan.tecnico : plan.contenido;

  function descargar(texto: string, cual: "tecnico" | "contenido") {
    const blob = new Blob([texto], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const ancla = document.createElement("a");
    ancla.href = url;
    ancla.download = `informe-interno-${cual}.md`;
    ancla.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div>
        <h3 className="text-base font-semibold">Informe interno · {informe.name}</h3>
        <p className="mt-1 text-sm text-tenue">
          {web.name} · del <span className="font-mono tabular-nums">{dia(rango.desde)}</span> al{" "}
          <span className="font-mono tabular-nums">{dia(rango.hasta)}</span>. Solo lo ves tú: no va en el enlace del cliente.
        </p>
      </div>

      <section aria-labelledby="interno-kpis" className="rounded-md border border-linea bg-panel p-4">
        <h4 id="interno-kpis" className="text-sm font-semibold">Cifras del periodo</h4>
        {kpis.length === 0 ? (
          <p className="mt-2 text-sm text-tenue">El informe no incluye la sección de analíticas o no hay datos en el periodo.</p>
        ) : (
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.map((k) => (
              <div key={k.nombre}>
                <dt className="text-xs font-medium tracking-wide text-tenue uppercase">{k.nombre}</dt>
                <dd className="text-lg font-semibold tabular-nums">
                  {k.valor === null ? "Sin datos" : formatearEntero(k.valor)}
                  {k.anterior !== null && k.valor !== null ? (
                    <span className="ml-2 text-xs font-normal text-tenue">antes {formatearEntero(k.anterior)}</span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-labelledby="interno-plan" className="flex flex-col gap-3 rounded-md border border-linea bg-panel p-4">
        <div>
          <h4 id="interno-plan" className="text-sm font-semibold">Plan de acciones</h4>
          <p className="mt-1 text-sm text-tenue">Los problemas abiertos de la web, separados por quién los arregla.</p>
        </div>
        {seoActivo ? (
          <>
            <div role="tablist" aria-label="Tipo de plan" className="flex gap-1 border-b border-linea">
              {(["tecnico", "contenido"] as const).map((cual) => (
                <button
                  key={cual}
                  type="button"
                  role="tab"
                  id={`interno-tab-${cual}`}
                  aria-selected={pestana === cual}
                  aria-controls="interno-tabpanel"
                  onClick={() => setPestana(cual)}
                  className={
                    "min-h-11 cursor-pointer rounded-t-sm px-3 text-sm font-medium " +
                    (pestana === cual ? "border-b-2 border-texto text-texto" : "text-tenue hover:bg-hover")
                  }
                >
                  {cual === "tecnico" ? "Técnico" : "Contenido"} ({plan.incluidos[cual]})
                </button>
              ))}
            </div>
            <pre role="tabpanel" id="interno-tabpanel" aria-labelledby={`interno-tab-${pestana}`} tabIndex={0} className="max-h-[45vh] overflow-auto rounded-sm bg-hover p-3 text-xs">
              {documento}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => descargar(documento, pestana)}>
                <Download className="size-4" aria-hidden="true" />
                Descargar .md
              </Button>
              <Button size="sm" onClick={() => copiar.mutate(documento)} disabled={copiar.isPending}>
                <Copy className="size-4" aria-hidden="true" />
                Copiar
              </Button>
            </div>
          </>
        ) : (
          <InlineNotice nivel="info" title="El módulo de SEO está apagado">
            No hay plan de acciones que mostrar para esta web. Enciende el módulo de SEO para que Atalaya lea sus problemas.
          </InlineNotice>
        )}
      </section>
    </div>
  );
}