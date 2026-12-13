import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useState } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { FiltroLateral, type GrupoFiltro } from "@/components/panel/filtro-lateral";
import type { NivelGravedad } from "@/components/panel/punto-gravedad";
import { EstadoVacio } from "@/components/seo/dato";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { rastreadorPaginasQuery, rastreadorResumenQuery } from "@/lib/queries";
import { FILTROS_PAGINAS, type GravedadFiltro } from "@/shared/rastreador-filtros";
import type { BusquedaRastreador } from "@/shared/rastreador-busqueda";
import { CabeceraRastreo } from "./cabecera-rastreo";
import { ConsultasPagina } from "./consultas-pagina";
import { ExportarCsv } from "./exportar-csv";
import { PaginaDetalle } from "./pagina-detalle";
import { PaginaTabla } from "./pagina-tabla";

const GRAVEDAD: Record<GravedadFiltro, NivelGravedad | undefined> = { grave: "alta", medio: "media", informativo: "informativa", positivo: "positivo", neutro: undefined };

interface Propiedades {
  siteId: string;
  busqueda: BusquedaRastreador;
  onBusqueda: (cambio: Partial<BusquedaRastreador>) => void;
}

/** Pantalla «Páginas» del rastreador: filtros con recuento, búsqueda, tabla paginada y los dos paneles laterales. */
export function PantallaPaginas({ siteId, busqueda, onBusqueda }: Propiedades) {
  const resumen = useQuery(rastreadorResumenQuery(siteId, busqueda.rastreo));
  const lista = useQuery({ ...rastreadorPaginasQuery(siteId, { filtro: busqueda.filtro, q: busqueda.q, orden: busqueda.orden, sentido: busqueda.sentido, pagina: busqueda.pagina, rastreo: busqueda.rastreo }), placeholderData: keepPreviousData });
  const [texto, setTexto] = useState(busqueda.q);

  if (resumen.isPending) return <Skeleton className="h-64 w-full" />;
  if (resumen.isError) return <ErrorPanel error={resumen.error} titulo="No se ha podido cargar el rastreador" onRetry={() => void resumen.refetch()} />;
  const r = resumen.data;
  const gestor = r.puedeGestionar && r.moduloActivo;

  const grupos: GrupoFiltro[] = [];
  for (const f of FILTROS_PAGINAS) {
    let grupo = grupos.find((g) => g.titulo === f.grupo);
    if (!grupo) {
      grupo = { clave: f.grupo.toLowerCase().replace(/[^a-z0-9]+/g, "-"), titulo: f.grupo, opciones: [], value: busqueda.filtro, onValueChange: (v) => onBusqueda({ filtro: v, pagina: 1 }) };
      grupos.push(grupo);
    }
    grupo.opciones.push({ value: f.clave, etiqueta: f.etiqueta, cuenta: r.recuentos.paginas[f.clave] ?? 0, gravedad: GRAVEDAD[f.gravedad] });
  }
  const criterio = FILTROS_PAGINAS.find((f) => f.clave === busqueda.filtro);

  return (
    <div className="flex flex-col gap-4">
      <CabeceraRastreo siteId={siteId} dominio={r.web.domain} finishedAt={r.finishedAt} puedeGestionar={r.puedeGestionar} moduloActivo={r.moduloActivo} rastreos={r.rastreos} rastreoActivo={r.rastreoActivo} noDisponible={r.rastreoNoDisponible} onRastreo={(id) => onBusqueda({ rastreo: id, pagina: 1, detalle: undefined, consultas: undefined })} />
      {!r.moduloActivo ? <EstadoVacio titulo="El módulo SEO está apagado">Enciéndelo en la configuración de la web para ver el rastreo.</EstadoVacio> : !r.tieneDetalle ? (
        <EstadoVacio titulo="Todavía no hay un rastreo con detalle">{gestor ? "Lanza un rastreo para ver aquí cada página con su estado, su tamaño y sus enlaces." : "Cuando se lance un rastreo, aquí verás cada página con su estado, su tamaño y sus enlaces."}</EstadoVacio>
      ) : (
        <>
          {r.detalleIncompleto ? <InlineNotice nivel="aviso" title="El detalle de este rastreo está incompleto">Algunas listas se han recortado para no sobrepasar los topes de datos; los recuentos pueden quedarse cortos.</InlineNotice> : null}
          <div className="flex flex-col gap-4 md:flex-row">
            <FiltroLateral grupos={grupos} titulo="Filtros de páginas" />
            <section aria-labelledby="titulo-paginas" className="flex min-w-0 flex-1 flex-col gap-3">
              <div>
                <h3 id="titulo-paginas" className="text-base font-semibold">{criterio?.etiqueta ?? "Todas las páginas"}</h3>
                {criterio ? <p className="text-tenue">{criterio.criterio}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <form role="search" className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); onBusqueda({ q: texto.trim(), pagina: 1 }); }}>
                  <label htmlFor="buscar-url" className="sr-only">Buscar URL, URL final o título</label>
                  <Input id="buscar-url" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar URL, URL final o título" maxLength={200} autoCapitalize="off" autoCorrect="off" className="min-h-11 min-w-0 flex-1" />
                  <Button type="submit" variant="secondary" size="sm" aria-label="Buscar"><Search className="size-4" aria-hidden="true" /></Button>
                  {busqueda.q !== "" ? (
                    <Button type="button" variant="secondary" size="sm" aria-label="Quitar la búsqueda" onClick={() => { setTexto(""); onBusqueda({ q: "", pagina: 1 }); }}><X className="size-4" aria-hidden="true" /></Button>
                  ) : null}
                </form>
                <ExportarCsv siteId={siteId} rastreo={r.rastreoActivo ?? undefined} filtro={busqueda.filtro} q={busqueda.q} orden={busqueda.orden} sentido={busqueda.sentido} />
              </div>
              {lista.isPending ? <Skeleton className="h-64 w-full" /> : lista.isError ? <ErrorPanel error={lista.error} titulo="No se han podido cargar las páginas" onRetry={() => void lista.refetch()} /> : lista.data.filas.length === 0 ? (
                <EstadoVacio titulo="Ninguna página coincide">Prueba con otro filtro o con otra búsqueda.</EstadoVacio>
              ) : (
                <PaginaTabla
                  filas={lista.data.filas}
                  filtro={busqueda.filtro}
                  total={lista.data.total}
                  pagina={lista.data.pagina}
                  tamano={lista.data.tamano}
                  puedeVerConsultas
                  onDetalle={(id) => onBusqueda({ detalle: id })}
                  onConsultas={(url) => onBusqueda({ consultas: url })}
                  onPagina={(pagina) => onBusqueda({ pagina })}
                />
              )}
            </section>
          </div>
        </>
      )}
      <PaginaDetalle siteId={siteId} rastreo={busqueda.rastreo} paginaId={busqueda.detalle ?? null} onCerrar={() => onBusqueda({ detalle: undefined })} />
      <ConsultasPagina siteId={siteId} url={busqueda.consultas ?? null} onCerrar={() => onBusqueda({ consultas: undefined })} />
    </div>
  );
}
