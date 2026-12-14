import { useQuery } from "@tanstack/react-query";
import { ETIQUETA_MOTIVO, esMotivoNoIndexable } from "../../shared/indexabilidad";
import { X } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import { formatearEntero } from "@/components/seo/formato";
import { PuntoGravedad } from "@/components/panel/punto-gravedad";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { rastreadorDetalleQuery } from "@/lib/queries";
import { FILTROS_PAGINAS } from "@/shared/rastreador-filtros";
import type { DetallePaginaUi } from "@/shared/rastreador-ui";
import { esUrlHttp, kilobytes, nivelEstado } from "./formato-pagina";

const SIN_DATO = "—";

function Enlace({ url }: { url: string }) {
  if (!esUrlHttp(url)) return <span className="break-all">{url}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className="break-all underline decoration-dotted underline-offset-4 hover:no-underline">
      {url}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="dato-rotulo">{rotulo}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function Contenido({ d }: { d: NonNullable<DetallePaginaUi["detalle"]> }) {
  const p = d.pagina;
  const problemas = d.problemas.map((clave) => FILTROS_PAGINAS.find((f) => f.clave === clave)).filter((f) => f !== undefined);
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="det-datos" className="tarjeta p-4">
        <h3 id="det-datos" className="mb-3 text-base font-semibold">Datos de la página</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="URL"><Enlace url={p.url} /></Campo>
          <Campo rotulo="URL final">{p.finalUrl ? <Enlace url={p.finalUrl} /> : SIN_DATO}</Campo>
          <Campo rotulo="Estado"><span className="inline-flex items-center gap-1.5"><PuntoGravedad nivel={nivelEstado(p.statusCode)} />{p.statusCode ?? SIN_DATO}</span></Campo>
          <Campo rotulo="Respuesta">{p.responseMs === null ? SIN_DATO : `${formatearEntero(p.responseMs)} ms`}</Campo>
          <Campo rotulo="Tamaño">{kilobytes(p.sizeBytes) ?? SIN_DATO}</Campo>
          <Campo rotulo="Palabras">{p.words === null ? SIN_DATO : formatearEntero(p.words)}</Campo>
          <Campo rotulo="Profundidad">{p.clickDepth ?? SIN_DATO}</Campo>
          <Campo rotulo="Tipo de recurso">{d.resourceType ?? SIN_DATO}</Campo>
          <Campo rotulo="Título">{p.title ? `${p.title} (${d.titleLength ?? p.title.length} caracteres)` : "Sin título"}</Campo>
          <Campo rotulo="Descripción">{p.description ? `${p.description} (${d.descriptionLength ?? p.description.length} caracteres)` : "Sin descripción"}</Campo>
          <Campo rotulo="H1">{p.h1Count === 0 ? "Sin H1" : `${p.h1Count}${d.h1Text ? `: ${d.h1Text}` : ""}`}</Campo>
          <Campo rotulo="H2">{d.h2Count}</Campo>
          <Campo rotulo="Indexabilidad">{p.indexable === null ? "Desconocida (rastreo anterior)" : p.indexable ? "Indexable" : `No indexable${esMotivoNoIndexable(p.nonIndexableReason) ? `: ${ETIQUETA_MOTIVO[p.nonIndexableReason]}` : ""}`}</Campo>
          <Campo rotulo="Canonical">{p.canonicalState}{p.canonicalUrl ? <> · <Enlace url={p.canonicalUrl} /></> : null}</Campo>
          <Campo rotulo="Enlaces">{formatearEntero(p.inboundLinks)} entrantes, {formatearEntero(p.internalLinksOut)} internos y {formatearEntero(p.externalLinksOut)} externos salientes</Campo>
        </dl>
      </section>

      <section aria-labelledby="det-problemas" className="tarjeta p-4">
        <h3 id="det-problemas" className="mb-3 text-base font-semibold">Problemas de la auditoría</h3>
        {problemas.length === 0 ? <p className="text-tenue">Esta página no incumple ninguna comprobación.</p> : (
          <ul className="flex flex-col gap-2">
            {problemas.map((f) => (
              <li key={f.clave}>
                <span className="inline-flex items-center gap-1.5 font-semibold"><PuntoGravedad nivel={f.gravedad === "grave" ? "alta" : "media"} mostrarTexto />{f.etiqueta}</span>
                <span className="block text-tenue">{f.criterio}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="det-entrantes" className="tarjeta p-4">
        <h3 id="det-entrantes" className="mb-3 text-base font-semibold">Enlaces entrantes ({formatearEntero(d.entrantes.length)}{d.entrantes.length >= 100 ? " o más" : ""})</h3>
        {d.entrantes.length === 0 ? <p className="text-tenue">Ninguna página rastreada enlaza a esta.</p> : (
          <ul className="flex flex-col gap-1.5">
            {d.entrantes.map((e, i) => (
              <li key={`${e.origen}-${i}`}><Enlace url={e.origen} />{e.anchor ? <span className="text-tenue"> · «{e.anchor}»</span> : null}{e.nofollow ? <span className="text-tenue"> · nofollow</span> : null}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="det-salientes" className="tarjeta p-4">
        <h3 id="det-salientes" className="mb-3 text-base font-semibold">Enlaces salientes ({formatearEntero(d.salientes.length)}{d.salientes.length >= 100 ? " o más" : ""})</h3>
        {d.salientes.length === 0 ? <p className="text-tenue">Esta página no tiene enlaces salientes registrados.</p> : (
          <ul className="flex flex-col gap-1.5">
            {d.salientes.map((e, i) => (
              <li key={`${e.url}-${i}`}>
                <Enlace url={e.url} />
                <span className="text-tenue"> · {e.ambito}{e.roto ? ` · roto${e.statusCode ? ` (${e.statusCode})` : ""}` : ""}{e.nofollow ? " · nofollow" : ""}{e.anchor ? ` · «${e.anchor}»` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="det-imagenes" className="tarjeta p-4">
        <h3 id="det-imagenes" className="mb-3 text-base font-semibold">Imágenes ({formatearEntero(d.imagenes.length)}{d.imagenes.length >= 100 ? " o más" : ""})</h3>
        {d.imagenes.length === 0 ? <p className="text-tenue">No hay imágenes registradas en esta página.</p> : (
          <ul className="flex flex-col gap-1.5">
            {d.imagenes.map((e, i) => (
              <li key={`${e.url}-${i}`}>
                <Enlace url={e.url} />
                <span className="text-tenue"> · {e.alt ? `alt «${e.alt}»` : "sin alt"}{e.rota ? " · rota" : ""}{e.sizeBytes !== null ? ` · ${kilobytes(e.sizeBytes)}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Panel lateral con todo lo conocido de una página del último rastreo; su estado abierto vive en la URL. */
export function PaginaDetalle({ siteId, paginaId, onCerrar, rastreo }: { rastreo?: string; siteId: string; paginaId: string | null; onCerrar: () => void }) {
  const lectura = useQuery(rastreadorDetalleQuery(siteId, paginaId, rastreo));
  return (
    <Sheet open={paginaId !== null} onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <SheetContent lado="derecha" className="w-full max-w-3xl gap-0 overflow-y-auto border border-linea-fuerte bg-panel text-texto sm:w-[48rem]">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <SheetTitle className="m-0 text-lg leading-tight font-semibold">Detalle de la página</SheetTitle>
            <SheetClose render={<button type="button" aria-label="Cerrar el detalle de la página" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2" />}>
              <X className="size-4" aria-hidden="true" />
            </SheetClose>
          </div>
          {lectura.isPending ? <p role="status" className="text-tenue">Cargando el detalle…</p> : lectura.isError ? <InlineNotice nivel="error" title="No se ha podido cargar el detalle">Inténtalo de nuevo en unos minutos.</InlineNotice> : lectura.data.detalle ? <Contenido d={lectura.data.detalle} /> : <InlineNotice nivel="aviso">Esta página ya no está en el último rastreo.</InlineNotice>}
        </div>
      </SheetContent>
    </Sheet>
  );
}
