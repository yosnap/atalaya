import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { InlineNotice } from "@/components/inline-notice";
import { solicitarInspeccion } from "@/server/ui/indexacion-functions";
import type { SeccionUi } from "@/shared/alertas-ui";
import { ESTADOS_INDEXACION, filtrarIndexacion, type BusquedaIndexacion, type EstadoUrlIndexacion, type FilaIndexacionUi, type IndexacionUi } from "@/shared/indexacion-ui";
import { EstadoVacio } from "./dato";
import { formatearDia } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

const ETIQUETA_ESTADO: Record<(typeof ESTADOS_INDEXACION)[number], string> = { todas: "Todas", indexada: "Indexadas", "no-indexada": "No indexadas", pendiente: "Pendientes", fallida: "Con fallo", "sin-inspeccionar": "Sin inspeccionar" };
const TEXTO_ESTADO: Record<EstadoUrlIndexacion, string> = { indexada: "Indexada", "no-indexada": "No indexada", pendiente: "Pendiente de inspección", fallida: "Falló", "sin-inspeccionar": "Sin inspeccionar" };
const COLOR_ESTADO: Record<EstadoUrlIndexacion, string> = { indexada: "text-positivo", "no-indexada": "text-error", pendiente: "text-ambar-texto", fallida: "text-error", "sin-inspeccionar": "text-tenue" };

function BotonInspeccionar({ siteId, fila, deshabilitado }: { siteId: string; fila: FilaIndexacionUi; deshabilitado: boolean }) {
  const { mutacion, error } = useEscrituraSeo<string, { nueva: boolean }>(
    siteId,
    (url) => solicitarInspeccion({ data: { siteId, url } }),
    (r) => (r.nueva ? "Se inspeccionará en la próxima pasada del trabajador." : "Esa URL ya estaba pedida."),
    "No hemos podido pedir la inspección. Inténtalo de nuevo.",
  );
  const etiqueta = fila.estado === "pendiente" ? "Pedida" : fila.estado === "fallida" ? "Reintentar" : "Inspeccionar";
  const rechazo = error.campos.url?.[0];
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant="secondary" className="min-h-11" disabled={deshabilitado || fila.estado === "pendiente" || mutacion.isPending} aria-label={`${etiqueta} ${fila.url}`} aria-describedby={rechazo ? `rechazo-${fila.url}` : undefined} onClick={() => mutacion.mutate(fila.url)}>
        {etiqueta}
      </Button>
      {rechazo ? <p id={`rechazo-${fila.url}`} role="alert" className="text-xs text-error">{rechazo}</p> : null}
    </div>
  );
}

/** Estado de indexación por URL, alimentado por la inspección de URL de Search Console. */
export function Indexacion({ siteId, datos, busqueda, onCambiar }: { siteId: string; datos: IndexacionUi & SeccionUi; busqueda: BusquedaIndexacion; onCambiar: (cambios: Partial<BusquedaIndexacion>) => void }) {
  const puedeEscribir = datos.puedeGestionar && datos.moduloActivo;
  const filas = filtrarIndexacion(datos.filas, busqueda);
  const total = (e: (typeof ESTADOS_INDEXACION)[number]) => (e === "todas" ? datos.filas.length : datos.filas.filter((f) => f.estado === e).length);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-tenue">
        Estado de cada URL según la inspección de Search Console. Las inspecciones comparten con la auditoría un tope de {datos.limiteDiario} al día (hoy se han usado {datos.usadasHoy}). Al pedir una, se atiende en la próxima pasada del trabajador; hay {datos.pendientes} de {datos.pendientesMax} pedidas.
      </p>
      {datos.truncado ? <InlineNotice nivel="aviso" title="Se muestran solo parte de las URLs">Hay más URLs de las que caben en pantalla; se enseñan las primeras por orden alfabético.</InlineNotice> : null}
      {datos.filas.length === 0 ? (
        <EstadoVacio titulo="Todavía no hay URLs con estado de indexación">Aparecerán las URLs de problemas abiertos y las que posicionan tus palabras clave. Conecta Search Console y lanza una auditoría para empezar.</EstadoVacio>
      ) : (
        <>
          <Tabs etiqueta="Estado de indexación" idBase="pestana-indexacion" value={busqueda.estado} onValueChange={(v) => onCambiar({ estado: v as BusquedaIndexacion["estado"] })} items={ESTADOS_INDEXACION.map((e) => ({ value: e, panelId: "panel-indexacion", etiqueta: `${ETIQUETA_ESTADO[e]} (${total(e)})` }))} />
          <div id="panel-indexacion" role="tabpanel" aria-labelledby={`pestana-indexacion-${busqueda.estado}`} className="flex flex-col gap-4">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-tenue" aria-hidden="true" />
              <Input type="search" aria-label="Buscar entre las URLs" placeholder="Buscar URL o palabra clave" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-11 pl-9" value={busqueda.q ?? ""} onChange={(e) => onCambiar({ q: e.target.value === "" ? undefined : e.target.value })} />
            </div>
            {filas.length === 0 ? (
              <EstadoVacio titulo="Ninguna URL coincide">Cambia el estado o la búsqueda.</EstadoVacio>
            ) : (
              <div className="overflow-x-auto">
                <table className="tabla-densa w-full text-left">
                  <caption className="sr-only">Estado de indexación por URL</caption>
                  <thead>
                    <tr>
                      <th scope="col">URL</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Cobertura</th>
                      <th scope="col">Palabras clave</th>
                      <th scope="col">Última inspección</th>
                      {puedeEscribir ? <th scope="col"><span className="sr-only">Acciones</span></th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => (
                      <tr key={f.url}>
                        <th scope="row" className="font-normal break-all">{f.url}</th>
                        <td><span className={COLOR_ESTADO[f.estado]}>{TEXTO_ESTADO[f.estado]}</span>{f.error ? <span className="block text-xs text-tenue">{f.error}</span> : null}</td>
                        <td>{f.cobertura ?? <span className="text-tenue">Sin dato</span>}</td>
                        <td>{f.palabras.length === 0 ? <span className="text-tenue">Ninguna</span> : f.palabras.join(", ")}</td>
                        <td>{f.inspeccionadaEn ? formatearDia(f.inspeccionadaEn) : <span className="text-tenue">Nunca</span>}</td>
                        {puedeEscribir ? <td><BotonInspeccionar siteId={siteId} fila={f} deshabilitado={false} /></td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
