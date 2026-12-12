import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { paginasDeConsultaQuery } from "@/lib/queries";
import { GSC_PAGINAS_CONSULTA_MAX, GSC_TIPO_BUSQUEDA_ETIQUETA, nivelCtr, NIVEL_TEXTO, nivelPosicion, type BusquedaSearchConsole, type PaginasDeConsultaUi } from "@/shared/search-console-ui";
import { formatearDecimal, formatearEntero } from "./formato";

function Contenido({ datos }: { datos: PaginasDeConsultaUi }) {
  if (datos.estado !== "ok") return <InlineNotice nivel={datos.estado === "error" ? "error" : "aviso"}>{datos.mensaje}</InlineNotice>;
  if (datos.mensaje) return <InlineNotice nivel="aviso">{datos.mensaje}</InlineNotice>;
  if (datos.paginas.length === 0) return <p className="text-tenue">Ninguna página ha recibido impresiones por esta consulta en el periodo.</p>;
  return (
    <>
      <div className="tarjeta overflow-x-auto">
        <table className="tabla-densa w-full text-left">
          <caption className="sr-only">Páginas que posicionan la consulta, con clics, impresiones, CTR y posición</caption>
          <thead>
            <tr>
              <th scope="col">Página</th>
              <th scope="col" className="text-right">Clics</th>
              <th scope="col" className="text-right">Impresiones</th>
              <th scope="col" className="text-right">CTR</th>
              <th scope="col" className="text-right">Posición</th>
            </tr>
          </thead>
          <tbody>
            {datos.paginas.map((p) => (
              <tr key={p.url}>
                <th scope="row" className="font-normal"><span className="break-all">{p.url}</span></th>
                <td className="text-right tabular-nums">{formatearEntero(p.clics)}</td>
                <td className="text-right tabular-nums">{formatearEntero(p.impresiones)}</td>
                <td className="text-right tabular-nums">{`${formatearDecimal(p.ctr * 100)} %`}<span className="sr-only"> ({NIVEL_TEXTO[nivelCtr(p.ctr)]})</span></td>
                <td className="text-right tabular-nums">{p.posicion > 0 ? formatearDecimal(p.posicion) : "—"}<span className="sr-only">{p.posicion > 0 ? ` (${NIVEL_TEXTO[nivelPosicion(p.posicion)]})` : ""}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos.hayMas ? <p className="text-sm text-tenue">Se muestran las {GSC_PAGINAS_CONSULTA_MAX} páginas con más clics; puede haber más.</p> : null}
    </>
  );
}

interface Propiedades {
  siteId: string;
  busqueda: BusquedaSearchConsole;
  onCerrar: () => void;
}

/**
 * Panel lateral con las URL que posicionan una consulta en el rango y el tipo de búsqueda de la pantalla. El estado
 * abierto vive en la URL (`consulta-paginas`); Escape y el botón cierran y el foco vuelve al botón que lo abrió.
 */
export function PanelPaginasConsulta({ siteId, busqueda, onCerrar }: Propiedades) {
  const consulta = busqueda["consulta-paginas"];
  const lectura = useQuery(paginasDeConsultaQuery(siteId, busqueda));
  const tipo = GSC_TIPO_BUSQUEDA_ETIQUETA[busqueda["tipo-busqueda"] ?? "web"];
  return (
    <Sheet open={Boolean(consulta)} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <SheetContent lado="derecha" className="w-full max-w-2xl gap-0 overflow-y-auto border border-linea-fuerte bg-panel text-texto sm:w-[40rem]">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="m-0 text-lg leading-tight font-semibold">
              Páginas de «<span className="break-all">{consulta}</span>»
            </SheetTitle>
            <SheetClose render={<button type="button" aria-label="Cerrar las páginas de la consulta" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2" />}>
              <X className="size-4" aria-hidden="true" />
            </SheetClose>
          </div>
          <p className="text-sm text-tenue">URL que posicionan esta consulta en el rango elegido. Tipo de búsqueda: {tipo}.</p>
          {lectura.isPending ? (
            <p role="status" className="text-tenue">Cargando las páginas…</p>
          ) : lectura.isError ? (
            <InlineNotice nivel="error" title="No se han podido cargar las páginas">Inténtalo de nuevo en unos minutos.</InlineNotice>
          ) : (
            <Contenido datos={lectura.data} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
