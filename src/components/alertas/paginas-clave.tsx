import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { anadirPaginaClave, quitarPaginaClave } from "@/server/ui/alertas-functions";

/**
 * Páginas clave del comprobador de etiquetas. Sin ninguna, el comprobador solo mira la portada, así que aquí
 * se explica para qué sirven, se añaden y se quitan. Rutas de la propia web: `/precios`, `/contacto`…
 */
export function PaginasClave({ siteId, paginas, puedeGestionar }: { siteId: string; paginas: string[]; puedeGestionar: boolean }) {
  const cliente = useQueryClient();
  const [url, setUrl] = useState("");
  const refrescar = async () => {
    await cliente.invalidateQueries({ queryKey: ["alertas", siteId] });
    await cliente.invalidateQueries({ queryKey: ["etiquetas", siteId] });
  };
  const anadir = useMutation({
    mutationFn: async () => unwrap(await anadirPaginaClave({ data: { siteId, url } })),
    onSuccess: async (r) => {
      setUrl("");
      toast.success(`${r.url} se comprobará en la próxima lectura de etiquetas.`);
      await refrescar();
    },
    onError: (error) => void aErrorDeFormulario(error, "No hemos podido añadir esa página. Revisa la ruta e inténtalo de nuevo."),
  });
  const quitar = useMutation({
    mutationFn: async (valor: string) => unwrap(await quitarPaginaClave({ data: { siteId, url: valor } })),
    onSuccess: async () => {
      toast.success("Página clave quitada. Dejará de comprobarse en la próxima lectura.");
      await refrescar();
    },
    onError: (error) => void aErrorDeFormulario(error, "No hemos podido quitar la página. Inténtalo de nuevo."),
  });

  return (
    <section aria-labelledby="titulo-paginas-clave" className="tarjeta">
      <div className="tarjeta-cabecera">
        <div className="min-w-0">
          <h3 id="titulo-paginas-clave" className="tarjeta-titulo">
            Páginas clave
          </h3>
          <p className="tarjeta-detalle">
            Las páginas que de verdad importan de esta web: la portada, una landing de campaña, una ficha de producto, el
            contacto. El comprobador revisa sus etiquetas (GA4, GTM y Clarity) en cada lectura; si no añades ninguna, solo
            mira la portada.
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4">
        {paginas.length === 0 ? (
          <p className="text-sm text-tenue">Todavía no hay ninguna. Añade la primera ruta abajo y empezará a comprobarse.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {paginas.map((p) => (
              <li key={p} className="flex items-center justify-between gap-3 rounded-sm border border-linea px-3 py-1.5">
                <span className="font-mono text-sm break-all">{p}</span>
                {puedeGestionar ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Quitar la página clave ${p}`}
                    disabled={quitar.isPending}
                    onClick={() => quitar.mutate(p)}
                  >
                    <X className="size-4" aria-hidden="true" />
                    Quitar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {puedeGestionar ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim() !== "") anadir.mutate();
            }}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <label htmlFor="pagina-clave" className="text-sm font-medium">
                Ruta o dirección de la página
              </label>
              <Input
                id="pagina-clave"
                name="pagina-clave"
                type="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="/precios o https://tudominio.com/precios"
                className="font-mono"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <p className="text-xs text-tenue">Ha de ser de esta misma web y con https. Se guarda como la escribas.</p>
            </div>
            <Button type="submit" variant="secondary" disabled={anadir.isPending || url.trim() === ""}>
              <Plus className="size-4" aria-hidden="true" />
              {anadir.isPending ? "Añadiendo…" : "Añadir página"}
            </Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
