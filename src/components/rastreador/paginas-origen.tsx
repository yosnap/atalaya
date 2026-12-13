import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import { formatearEntero } from "@/components/seo/formato";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { rastreadorOrigenesQuery } from "@/lib/queries";
import type { TipoDestino } from "@/shared/rastreador-destinos";
import { TOPE_ORIGENES } from "@/shared/rastreador-filtros";
import { esUrlHttp } from "./formato-pagina";

/** Panel lateral con las páginas que contienen un destino; su estado abierto vive en la URL. El ancla y el alt son texto no confiable: React los escapa. */
export function PaginasOrigen({ siteId, tipo, destinoId, onCerrar, rastreo }: { rastreo?: string; siteId: string; tipo: TipoDestino; destinoId: string | null; onCerrar: () => void }) {
  const lectura = useQuery(rastreadorOrigenesQuery(siteId, tipo, destinoId, rastreo));
  const rotulo = tipo === "enlaces" ? "ancla" : "alt";
  return (
    <Sheet open={destinoId !== null} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <SheetContent lado="derecha" className="w-full max-w-3xl gap-0 overflow-y-auto border border-linea-fuerte bg-panel text-texto sm:w-[40rem]">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="m-0 text-lg leading-tight font-semibold">Páginas de origen</SheetTitle>
            <SheetClose render={<button type="button" aria-label="Cerrar las páginas de origen" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2" />}>
              <X className="size-4" aria-hidden="true" />
            </SheetClose>
          </div>
          {lectura.isPending ? <p role="status" className="text-tenue">Cargando las páginas de origen…</p> : lectura.isError ? <InlineNotice nivel="error" title="No se han podido cargar las páginas de origen">Inténtalo de nuevo en unos minutos.</InlineNotice> : !lectura.data.destino ? <InlineNotice nivel="aviso">Este destino ya no está en el último rastreo.</InlineNotice> : (
            <>
              <p className="break-all"><span className="dato-rotulo block">Destino</span>{lectura.data.destino.url}</p>
              <h3 className="text-base font-semibold">{formatearEntero(lectura.data.total)} {lectura.data.total === 1 ? "aparición" : "apariciones"}{lectura.data.total > TOPE_ORIGENES ? ` (se muestran las primeras ${TOPE_ORIGENES})` : ""}</h3>
              {lectura.data.total < lectura.data.destino.usos ? <p className="text-tenue">El rastreo se truncó: se guardaron {formatearEntero(lectura.data.total)} de las {formatearEntero(lectura.data.destino.usos)} apariciones contadas.</p> : null}
              <ul className="flex flex-col gap-2">
                {lectura.data.origenes.map((o, i) => (
                  <li key={`${o.pageUrl}-${i}`} className="flex flex-col gap-0.5">
                    {esUrlHttp(o.pageUrl) ? (
                      <a href={o.pageUrl} target="_blank" rel="noreferrer noopener" className="break-all underline decoration-dotted underline-offset-4 hover:no-underline">
                        {o.pageUrl}
                        <span className="sr-only"> (se abre en una pestaña nueva)</span>
                      </a>
                    ) : <span className="break-all">{o.pageUrl}</span>}
                    <span className="break-words text-tenue">{o.texto ? `${rotulo} «${o.texto}»` : `sin ${rotulo}`}{o.nofollow ? " · nofollow" : ""}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
