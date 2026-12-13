import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { InlineNotice } from "@/components/inline-notice";
import { formatearDecimal, formatearEntero } from "@/components/seo/formato";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { rastreadorConsultasQuery } from "@/lib/queries";
import { TOPE_CONSULTAS_PAGINA, type ConsultasDePaginaUi } from "@/shared/rastreador-ui";

function Contenido({ datos }: { datos: ConsultasDePaginaUi }) {
  if (datos.estado === "modulo-apagado") return <InlineNotice nivel="aviso">{datos.mensaje}</InlineNotice>;
  if (datos.estado === "sin-conexion")
    return (
      <InlineNotice nivel="aviso" title="Search Console no está conectado">
        Conecta Google en <Link to="/integraciones/google" className="underline">Integraciones</Link> y vincula la propiedad de esta web para ver aquí las consultas de cada página.
      </InlineNotice>
    );
  if (datos.estado !== "ok") return <InlineNotice nivel="error">{datos.mensaje}</InlineNotice>;
  if (!datos.enPropiedad) return <InlineNotice nivel="aviso" title="Esta URL no está en la propiedad conectada">{datos.mensaje}</InlineNotice>;
  if (datos.consultas.length === 0) return <p className="text-tenue">Google no ha registrado impresiones para esta página en los últimos 28 días. Es una respuesta válida: la URL pertenece a la propiedad pero no ha aparecido en búsquedas web en ese periodo.</p>;
  return (
    <>
      <div className="tarjeta overflow-x-auto">
        <table className="tabla-densa w-full text-left">
          <caption className="sr-only">Consultas de la página con clics, impresiones, CTR y posición</caption>
          <thead>
            <tr>
              <th scope="col">Consulta</th>
              <th scope="col" className="text-right">Clics</th>
              <th scope="col" className="text-right">Impresiones</th>
              <th scope="col" className="text-right">CTR</th>
              <th scope="col" className="text-right">Posición</th>
            </tr>
          </thead>
          <tbody>
            {datos.consultas.map((c) => (
              <tr key={c.consulta}>
                <th scope="row" className="font-normal"><span className="break-words">{c.consulta}</span></th>
                <td className="text-right tabular-nums">{formatearEntero(c.clics)}</td>
                <td className="text-right tabular-nums">{formatearEntero(c.impresiones)}</td>
                <td className="text-right tabular-nums">{`${formatearDecimal(c.ctr * 100)} %`}</td>
                <td className="text-right tabular-nums">{c.posicion > 0 ? formatearDecimal(c.posicion) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos.hayMas ? <p className="text-sm text-tenue">Se muestran las {TOPE_CONSULTAS_PAGINA} consultas con más clics; puede haber más.</p> : null}
    </>
  );
}

/** Panel lateral con las consultas de Search Console de una página rastreada; solo pide a Google con el panel abierto. */
export function ConsultasPagina({ siteId, url, onCerrar }: { siteId: string; url: string | null; onCerrar: () => void }) {
  const lectura = useQuery(rastreadorConsultasQuery(siteId, url));
  return (
    <Sheet open={url !== null} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <SheetContent lado="derecha" className="w-full max-w-2xl gap-0 overflow-y-auto border border-linea-fuerte bg-panel text-texto sm:w-[40rem]">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="m-0 text-lg leading-tight font-semibold">Consultas de <span className="break-all">{url}</span></SheetTitle>
            <SheetClose render={<button type="button" aria-label="Cerrar las consultas de la página" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2" />}>
              <X className="size-4" aria-hidden="true" />
            </SheetClose>
          </div>
          <p className="text-sm text-tenue">Consultas de búsqueda web de los últimos 28 días con las que Google ha mostrado esta página.</p>
          {lectura.isPending ? <p role="status" className="text-tenue">Cargando las consultas…</p> : lectura.isError ? <InlineNotice nivel="error" title="No se han podido cargar las consultas">Inténtalo de nuevo en unos minutos.</InlineNotice> : <Contenido datos={lectura.data} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
