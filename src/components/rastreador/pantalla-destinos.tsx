import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useState } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { FiltroLateral, type GrupoFiltro } from "@/components/panel/filtro-lateral";
import type { NivelGravedad } from "@/components/panel/punto-gravedad";
import { EstadoVacio } from "@/components/seo/dato";
import { formatearEntero } from "@/components/seo/formato";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { rastreadorEnlacesQuery, rastreadorImagenesQuery, rastreadorResumenQuery } from "@/lib/queries";
import type { BusquedaDestinos, TipoDestino } from "@/shared/rastreador-destinos";
import { FILTROS_ENLACES, FILTROS_IMAGENES, type GravedadFiltro } from "@/shared/rastreador-filtros";
import { CabeceraRastreo } from "./cabecera-rastreo";
import { EnlaceTabla, ImagenTabla } from "./destino-tablas";
import { ExportarCsv } from "./exportar-csv";
import { PaginasOrigen } from "./paginas-origen";

const GRAVEDAD: Record<GravedadFiltro, NivelGravedad | undefined> = { grave: "alta", medio: "media", informativo: "informativa", positivo: "positivo", neutro: undefined };

const TEXTOS = {
  enlaces: { catalogo: FILTROS_ENLACES, titulo: "Filtros de enlaces", todo: "Todos los enlaces", unidad: "destinos de enlace", vacio: "Todavía no hay enlaces del rastreo", buscar: "Buscar URL de destino", pistaVacio: "Aquí verás cada destino enlazado, de dónde sale y qué problemas tiene." },
  imagenes: { catalogo: FILTROS_IMAGENES, titulo: "Filtros de imágenes", todo: "Todas las imágenes", unidad: "imágenes", vacio: "Todavía no hay imágenes del rastreo", buscar: "Buscar URL de imagen", pistaVacio: "Aquí verás cada imagen, de dónde sale y qué problemas tiene." },
} as const;

interface Propiedades {
  siteId: string;
  tipo: TipoDestino;
  busqueda: BusquedaDestinos;
  onBusqueda: (cambio: Partial<BusquedaDestinos>) => void;
}

/** Pantallas «Enlaces» e «Imágenes» del rastreador: filtros con recuento, búsqueda, tabla paginada, CSV y panel de páginas de origen. */
export function PantallaDestinos({ siteId, tipo, busqueda, onBusqueda }: Propiedades) {
  const resumen = useQuery(rastreadorResumenQuery(siteId, busqueda.rastreo));
  const consulta = { filtro: busqueda.filtro, q: busqueda.q, orden: busqueda.orden, sentido: busqueda.sentido, pagina: busqueda.pagina, rastreo: busqueda.rastreo };
  const enlaces = useQuery({ ...rastreadorEnlacesQuery(siteId, consulta), enabled: tipo === "enlaces" });
  const imagenes = useQuery({ ...rastreadorImagenesQuery(siteId, consulta), enabled: tipo === "imagenes" });
  const lista = tipo === "enlaces" ? enlaces : imagenes;
  const [texto, setTexto] = useState(busqueda.q);
  const t = TEXTOS[tipo];

  if (resumen.isPending) return <Skeleton className="h-64 w-full" />;
  if (resumen.isError) return <ErrorPanel error={resumen.error} titulo="No se ha podido cargar el rastreador" onRetry={() => void resumen.refetch()} />;
  const r = resumen.data;
  const gestor = r.puedeGestionar && r.moduloActivo;
  const recuentos: Record<string, number> = tipo === "enlaces" ? r.recuentos.enlaces : r.recuentos.imagenes;
  const truncada = r.aparicionesTruncadas || (tipo === "enlaces" ? r.linksTruncados : r.imagenesTruncadas);

  const grupos: GrupoFiltro[] = [];
  for (const f of t.catalogo) {
    let grupo = grupos.find((g) => g.titulo === f.grupo);
    if (!grupo) {
      grupo = { clave: f.grupo.toLowerCase().replace(/[^a-z0-9]+/g, "-"), titulo: f.grupo, opciones: [], value: busqueda.filtro, onValueChange: (v) => onBusqueda({ filtro: v, pagina: 1 }) };
      grupos.push(grupo);
    }
    grupo.opciones.push({ value: f.clave, etiqueta: f.etiqueta, cuenta: recuentos[f.clave] ?? 0, gravedad: GRAVEDAD[f.gravedad] });
  }
  const criterio = t.catalogo.find((f) => f.clave === busqueda.filtro);
  const datos = lista.data;
  const ultima = datos ? Math.max(1, Math.ceil(datos.total / datos.tamano)) : 1;
  const desde = datos && datos.total > 0 ? (datos.pagina - 1) * datos.tamano + 1 : 0;
  const hasta = datos ? Math.min(datos.total, datos.pagina * datos.tamano) : 0;

  return (
    <div className="flex flex-col gap-4">
      <CabeceraRastreo siteId={siteId} dominio={r.web.domain} finishedAt={r.finishedAt} puedeGestionar={r.puedeGestionar} moduloActivo={r.moduloActivo} rastreos={r.rastreos} rastreoActivo={r.rastreoActivo} noDisponible={r.rastreoNoDisponible} onRastreo={(id) => onBusqueda({ rastreo: id, pagina: 1, origen: undefined })} />
      {!r.moduloActivo ? <EstadoVacio titulo="El módulo SEO está apagado">Enciéndelo en la configuración de la web para ver el rastreo.</EstadoVacio> : !r.tieneDetalle ? (
        <EstadoVacio titulo={t.vacio}>{gestor ? `Lanza un rastreo. ${t.pistaVacio}` : t.pistaVacio}</EstadoVacio>
      ) : (
        <>
          {truncada ? <InlineNotice nivel="aviso" title="Este rastreo quedó truncado por el tope de apariciones">Se guardaron solo las primeras apariciones y destinos: los recuentos y los usos pueden quedarse cortos.</InlineNotice> : null}
          <div className="flex flex-col gap-4 md:flex-row">
            <FiltroLateral grupos={grupos} titulo={t.titulo} />
            <section aria-labelledby="titulo-destinos" className="flex min-w-0 flex-1 flex-col gap-3">
              <div>
                <h3 id="titulo-destinos" className="text-base font-semibold">{criterio?.etiqueta ?? t.todo}</h3>
                {criterio ? <p className="text-tenue">{criterio.criterio}</p> : null}
                {datos ? <p className="text-tenue" role="status">{formatearEntero(datos.total)} {t.unidad} únicos · {formatearEntero(datos.apariciones)} apariciones en las páginas rastreadas</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <form role="search" className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); onBusqueda({ q: texto.trim(), pagina: 1 }); }}>
                  <label htmlFor="buscar-destino" className="sr-only">{t.buscar}</label>
                  <Input id="buscar-destino" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t.buscar} maxLength={200} autoCapitalize="off" autoCorrect="off" className="min-h-11 min-w-0 flex-1" />
                  <Button type="submit" variant="secondary" size="sm" aria-label="Buscar"><Search className="size-4" aria-hidden="true" /></Button>
                  {busqueda.q !== "" ? (
                    <Button type="button" variant="secondary" size="sm" aria-label="Quitar la búsqueda" onClick={() => { setTexto(""); onBusqueda({ q: "", pagina: 1 }); }}><X className="size-4" aria-hidden="true" /></Button>
                  ) : null}
                </form>
                <ExportarCsv siteId={siteId} rastreo={r.rastreoActivo ?? undefined} pantalla={tipo} filtro={busqueda.filtro} q={busqueda.q} orden={busqueda.orden} sentido={busqueda.sentido} />
              </div>
              {lista.isPending ? <Skeleton className="h-64 w-full" /> : lista.isError ? <ErrorPanel error={lista.error} titulo="No se ha podido cargar la lista" onRetry={() => void lista.refetch()} /> : datos && datos.filas.length === 0 ? (
                <EstadoVacio titulo="Nada coincide">Prueba con otro filtro o con otra búsqueda.</EstadoVacio>
              ) : (
                <div className="flex flex-col gap-3">
                  {tipo === "enlaces" ? <EnlaceTabla filas={enlaces.data?.filas ?? []} onOrigen={(id) => onBusqueda({ origen: id })} /> : <ImagenTabla filas={imagenes.data?.filas ?? []} onOrigen={(id) => onBusqueda({ origen: id })} />}
                  {datos ? (
                    <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-tenue">{`${formatearEntero(desde)} a ${formatearEntero(hasta)} de ${formatearEntero(datos.total)}`}</p>
                      <div className="flex items-center gap-2">
                        <Button type="button" variant="secondary" size="sm" disabled={datos.pagina <= 1} onClick={() => onBusqueda({ pagina: datos.pagina - 1 })}><ChevronLeft className="size-4" aria-hidden="true" />Anterior</Button>
                        <span className="tabular-nums text-tenue">Página {formatearEntero(datos.pagina)} de {formatearEntero(ultima)}</span>
                        <Button type="button" variant="secondary" size="sm" disabled={datos.pagina >= ultima} onClick={() => onBusqueda({ pagina: datos.pagina + 1 })}>Siguiente<ChevronRight className="size-4" aria-hidden="true" /></Button>
                      </div>
                    </nav>
                  ) : null}
                </div>
              )}
            </section>
          </div>
        </>
      )}
      <PaginasOrigen siteId={siteId} rastreo={busqueda.rastreo} tipo={tipo} destinoId={busqueda.origen ?? null} onCerrar={() => onBusqueda({ origen: undefined })} />
    </div>
  );
}
