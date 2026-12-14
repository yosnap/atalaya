import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { PuntoGravedad } from "@/components/panel/punto-gravedad";
import { Button } from "@/components/ui/button";
import { formatearEntero } from "@/components/seo/formato";
import { ETIQUETA_MOTIVO, esMotivoNoIndexable } from "@/shared/indexabilidad";
import type { FilaPaginaUi } from "@/shared/rastreador-ui";
import { kilobytes, nivelEstado, partesUrl } from "./formato-pagina";

const SIN_DATO = "—";

interface Propiedades {
  filas: FilaPaginaUi[];
  filtro: string;
  total: number;
  pagina: number;
  tamano: number;
  puedeVerConsultas: boolean;
  onDetalle: (id: string) => void;
  onConsultas: (url: string) => void;
  onPagina: (pagina: number) => void;
}

/** Las columnas extra dependen del filtro: títulos y descripciones enseñan su texto; los enlaces, sus recuentos. */
function columnaExtra(filtro: string): "descripcion" | "enlaces" | null {
  if (filtro.includes("descripcion")) return "descripcion";
  if (filtro.includes("enlace") || filtro.includes("huerfan") || filtro.includes("entrante")) return "enlaces";
  return null;
}

export function PaginaTabla({ filas, filtro, total, pagina, tamano, puedeVerConsultas, onDetalle, onConsultas, onPagina }: Propiedades) {
  const extra = columnaExtra(filtro);
  const ultima = Math.max(1, Math.ceil(total / tamano));
  const desde = total === 0 ? 0 : (pagina - 1) * tamano + 1;
  const hasta = Math.min(total, pagina * tamano);
  return (
    <div className="flex flex-col gap-3">
      <div className="tarjeta overflow-x-auto">
        <table className="tabla-densa w-full text-left">
          <caption className="sr-only">Páginas rastreadas con su estado, tiempo de respuesta, tamaño, palabras y profundidad</caption>
          <thead>
            <tr>
              <th scope="col">URL</th>
              <th scope="col">Estado</th>
              <th scope="col" className="text-right">Respuesta</th>
              <th scope="col" className="text-right">Tamaño</th>
              <th scope="col" className="text-right">Palabras</th>
              <th scope="col" className="text-right">Profundidad</th>
              {extra === "descripcion" ? <th scope="col">Descripción</th> : null}
              {extra === "enlaces" ? <th scope="col" className="text-right">Enlaces entrantes</th> : null}
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const { dominio, ruta } = partesUrl(f.url);
              return (
                <tr key={f.id}>
                  <th scope="row" className="max-w-md font-normal">
                    <button type="button" onClick={() => onDetalle(f.id)} className="min-h-11 w-full cursor-pointer text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
                      <span className="break-all"><span className="font-semibold">{dominio}</span><span className="text-tenue">{ruta}</span></span>
                      {f.title ? <span className="block break-words text-tenue">{f.title}</span> : null}
                      {f.indexable === false ? <span className="block text-tenue">No indexable{esMotivoNoIndexable(f.nonIndexableReason) ? `: ${ETIQUETA_MOTIVO[f.nonIndexableReason]}` : ""}</span> : null}
                    </button>
                  </th>
                  <td>
                    <span className="inline-flex items-center gap-1.5">
                      <PuntoGravedad nivel={nivelEstado(f.statusCode)} />
                      <span className="tabular-nums">{f.statusCode ?? SIN_DATO}</span>
                    </span>
                  </td>
                  <td className="text-right tabular-nums">{f.responseMs === null ? SIN_DATO : `${formatearEntero(f.responseMs)} ms`}</td>
                  <td className="text-right tabular-nums">{kilobytes(f.sizeBytes) ?? SIN_DATO}</td>
                  <td className="text-right tabular-nums">{f.words === null ? SIN_DATO : formatearEntero(f.words)}</td>
                  <td className="text-right tabular-nums">{f.clickDepth === null ? SIN_DATO : f.clickDepth}</td>
                  {extra === "descripcion" ? <td className="max-w-xs break-words">{f.description ?? SIN_DATO}</td> : null}
                  {extra === "enlaces" ? <td className="text-right tabular-nums">{formatearEntero(f.inboundLinks)}</td> : null}
                  <td className="text-right">
                    {puedeVerConsultas ? (
                      <Button type="button" variant="secondary" size="sm" onClick={() => onConsultas(f.url)} aria-label={`Ver las consultas de ${f.url}`}>
                        <Search className="size-4" aria-hidden="true" />
                        Consultas
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <nav aria-label="Paginación de páginas rastreadas" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-tenue" role="status">{total === 0 ? "Sin resultados" : `${formatearEntero(desde)} a ${formatearEntero(hasta)} de ${formatearEntero(total)}`}</p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)}>
            <ChevronLeft className="size-4" aria-hidden="true" />
            Anterior
          </Button>
          <span className="tabular-nums text-tenue">Página {formatearEntero(pagina)} de {formatearEntero(ultima)}</span>
          <Button type="button" variant="secondary" size="sm" disabled={pagina >= ultima} onClick={() => onPagina(pagina + 1)}>
            Siguiente
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </nav>
    </div>
  );
}
