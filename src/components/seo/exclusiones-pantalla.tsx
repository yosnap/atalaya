import { useQuery } from "@tanstack/react-query";
import { Plus, Scale, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { Tarjeta } from "@/components/panel/tarjeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { exclusionesQuery } from "@/lib/queries";
import { anadirExclusion, quitarExclusionRegla } from "@/server/ui/exclusiones-functions";
import { patronExclusionSchema } from "@/shared/exclusiones";
import type { ExclusionesUi, ResultadoExclusionesUi } from "@/shared/exclusiones-ui";

const resumen = (r: ResultadoExclusionesUi): string => {
  const partes = [r.anadidas > 0 ? `${r.anadidas} regla${r.anadidas === 1 ? "" : "s"} añadida${r.anadidas === 1 ? "" : "s"}` : null, `${r.excluidos} problema${r.excluidos === 1 ? "" : "s"} ocultado${r.excluidos === 1 ? "" : "s"}`, r.reabiertos > 0 ? `${r.reabiertos} reabierto${r.reabiertos === 1 ? "" : "s"}` : null];
  return partes.filter(Boolean).join(", ") + ".";
};

function FormularioRegla({ siteId, datos }: { siteId: string; datos: ExclusionesUi }) {
  const [patron, setPatron] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const { mutacion, error } = useEscrituraSeo(siteId, (v: { patron?: string; legales: boolean }) => anadirExclusion({ data: { siteId, ...v } }), resumen, "No se ha podido añadir la regla.", () => setPatron(""));
  const lleno = datos.reglas.length >= datos.maximo;
  const mensaje = local ?? error.campos.patron?.[0];

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const analizado = patronExclusionSchema.safeParse(patron);
    if (!analizado.success) return setLocal(analizado.error.issues[0]?.message ?? "La ruta no es válida.");
    setLocal(null);
    mutacion.mutate({ patron: analizado.data, legales: false });
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-3 p-4">
      <p className="text-tenue">
        Escribe la ruta exacta (<code>/aviso-legal</code>) o un prefijo con <code>*</code> al final (<code>/recursos/r/*</code>). Las páginas excluidas no generan problemas de contenido ni entran en el plan de acción. Hasta {datos.maximo} reglas ({datos.reglas.length} en uso).
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="exclusion-patron" className="text-sm font-medium">Ruta o patrón</label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="exclusion-patron"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="/recursos/r/*"
            value={patron}
            onChange={(e) => { setPatron(e.target.value); setLocal(null); }}
            disabled={lleno}
            aria-invalid={mensaje ? true : undefined}
            aria-describedby={mensaje ? "error-exclusion-patron" : undefined}
            className="min-w-64 flex-1"
          />
          <Button type="submit" disabled={lleno || mutacion.isPending || patron.trim() === ""}>
            <Plus aria-hidden="true" />
            {mutacion.isPending ? "Añadiendo" : "Añadir regla"}
          </Button>
        </div>
        {mensaje ? <p id="error-exclusion-patron" role="alert" className="text-sm text-error">{mensaje}</p> : null}
      </div>
      {datos.legalesSugeridas.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-linea bg-hover p-3">
          <p className="min-w-64 flex-1 text-sm">
            El último rastreo incluye páginas legales: <span className="font-medium">{datos.legalesSugeridas.join(", ")}</span>.
          </p>
          <Button type="button" variant="secondary" disabled={lleno || mutacion.isPending} onClick={() => mutacion.mutate({ legales: true })}>
            <Scale aria-hidden="true" />
            Excluir páginas legales
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function Contenido({ siteId, datos }: { siteId: string; datos: ExclusionesUi }) {
  const { mutacion: quitar } = useEscrituraSeo(siteId, (id: string) => quitarExclusionRegla({ data: { siteId, id } }), (r) => `Regla quitada. ${resumen(r)}`, "No se ha podido quitar la regla.");
  return (
    <div className="grid gap-4">
      <Tarjeta titulo="Reglas de exclusión" detalle={`${datos.problemasExcluidos} problema${datos.problemasExcluidos === 1 ? "" : "s"} de contenido oculto${datos.problemasExcluidos === 1 ? "" : "s"} por estas reglas.`}>
        <FormularioRegla siteId={siteId} datos={datos} />
        {datos.reglas.length === 0 ? (
          <p className="border-t border-linea p-4 text-tenue">Aún no hay reglas. Todas las páginas indexables cuentan.</p>
        ) : (
          <ul className="border-t border-linea">
            {datos.reglas.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 border-b border-linea px-4 last:border-b-0">
                <code className="break-all py-2">{r.patron}</code>
                <Button type="button" variant="ghost" className="min-h-11 min-w-11" aria-label={`Quitar la regla ${r.patron}`} disabled={quitar.isPending} onClick={() => quitar.mutate(r.id)}>
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}

/** Pestaña «Exclusiones» de la configuración de la web. */
export function ExclusionesPantalla({ siteId }: { siteId: string }) {
  const consulta = useQuery(exclusionesQuery(siteId));
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando las exclusiones</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar las exclusiones" />;
  return <Contenido siteId={siteId} datos={consulta.data} />;
}
