import { Download, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { ChartLine } from "@/components/chart-line";
import { Confirmar } from "@/components/alertas/confirmar";
import { InlineNotice } from "@/components/inline-notice";
import { Tabs } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { quitarPalabrasSeleccion } from "@/server/ui/rangos-functions";
import type { PalabrasSeoUi } from "@/server/ui/seo-functions";
import { DISPOSITIVOS_RANGOS, dispositivoPorDefecto, filtrarYOrdenarRangos, type BusquedaRangos, type OrdenRangos } from "@/shared/rangos-ui";
import { slugsDePalabras } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { Frescura } from "./frescura";
import { ETIQUETA_DISPOSITIVO } from "./formato";
import { FormularioPalabras } from "./palabras-formulario";
import { PalabrasTabla } from "./palabras-tabla";
import { useEscrituraSeo } from "./use-escritura-seo";

type Cambios = Partial<Pick<BusquedaRangos, "dispositivo" | "q" | "orden" | "sentido" | "palabra">>;

/** Palabras clave seguidas: pestañas por dispositivo, búsqueda, orden y selección en bloque; el estado de vista va en la URL. */
export function PalabrasSeo({ siteId, datos, busqueda, onCambiar }: { siteId: string; datos: PalabrasSeoUi; busqueda: BusquedaRangos; onCambiar: (cambios: Cambios) => void }) {
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const { mutacion: quitar } = useEscrituraSeo<string[], { quitadas: number }>(
    siteId,
    (keywordIds) => quitarPalabrasSeleccion({ data: { siteId, keywordIds } }),
    (r) => `${r.quitadas} ${r.quitadas === 1 ? "palabra clave quitada" : "palabras clave quitadas"}. Conservan su historial.`,
    "No hemos podido quitar las palabras clave. Inténtalo de nuevo.",
    () => setSeleccion(new Set()),
  );
  const puedeEscribir = datos.puedeGestionar && datos.moduloActivo;
  const dispositivo = busqueda.dispositivo ?? dispositivoPorDefecto(datos.filas);
  const otroDispositivo = dispositivo === "movil" ? "escritorio" : "movil";
  const filas = filtrarYOrdenarRangos(datos.filas, { dispositivo, q: busqueda.q, orden: busqueda.orden, sentido: busqueda.sentido });
  const total = (d: string) => datos.filas.filter((f) => f.device === d).length;
  const visibles = new Set(filas.map((f) => f.id));
  const seleccionVisible = [...seleccion].filter((id) => visibles.has(id));
  const slugs = slugsDePalabras(datos.palabras.map((p) => ({ id: p.id, keyword: p.datosExternos.keyword })));
  const elegida = datos.palabras.find((p) => slugs.get(p.id) === busqueda.palabra);
  const historico = elegida ? datos.posiciones.filter((r) => r.keywordId === elegida.id).sort((a, b) => a.date.localeCompare(b.date)) : [];
  const serie = elegida ? [{ id: "posicion", nombre: "Posición", baseDia: "Europe/Madrid", puntos: historico.map((p) => ({ dia: p.date, valor: p.position })) }] : [];

  function ordenar(o: OrdenRangos) {
    onCambiar(busqueda.orden === o ? { sentido: busqueda.sentido === "asc" ? "desc" : "asc" } : { orden: o, sentido: "asc" });
  }
  function alternar(id: string, marcada: boolean) {
    setSeleccion((actual) => {
      const nueva = new Set(actual);
      if (marcada) nueva.add(id);
      else nueva.delete(id);
      return nueva;
    });
  }
  const csv = `/api/seo/palabras-clave/csv?${new URLSearchParams({ siteId, dispositivo, ...(busqueda.q ? { q: busqueda.q } : {}) }).toString()}`;

  return (
    <div className="flex flex-col gap-6">
      {puedeEscribir ? <FormularioPalabras siteId={siteId} deshabilitado={false} maximoActivas={datos.maximoActivas} activas={datos.palabras.length} /> : null}
      <Frescura fuente="Posiciones" estado={datos.frescura} />
      {datos.truncado ? <InlineNotice nivel="aviso" title="Se muestran solo parte de las posiciones">El rango tiene más filas de las que caben en pantalla y se han recortado las más antiguas. Los valores más recientes son correctos.</InlineNotice> : null}
      {datos.palabras.length === 0 ? (
        <EstadoVacio titulo="Todavía no sigues ninguna palabra clave">Añade las palabras por las que quieres saber en qué posición sale la web. Máximo {datos.maximoActivas} activas.</EstadoVacio>
      ) : (
        <>
          <p className="text-tenue">
            {datos.palabras.length} de {datos.maximoActivas} palabras clave activas (una por palabra y dispositivo). Una posición menor es mejor; «Sin posición» significa fuera de los 20 primeros resultados. El otro dispositivo se activa palabra a palabra, con el coste a la vista.
          </p>
          <Tabs
            etiqueta="Dispositivo"
            idBase="pestana-dispositivo"
            value={dispositivo}
            onValueChange={(v) => {
              setSeleccion(new Set());
              onCambiar({ dispositivo: v as BusquedaRangos["dispositivo"] });
            }}
            items={DISPOSITIVOS_RANGOS.map((d) => ({ value: d, panelId: "panel-dispositivo", etiqueta: `${ETIQUETA_DISPOSITIVO[d]} (${total(d)})` }))}
          />
          <div id="panel-dispositivo" role="tabpanel" aria-labelledby={`pestana-dispositivo-${dispositivo}`} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-tenue" aria-hidden="true" />
                <Input type="search" aria-label="Buscar entre las palabras clave" placeholder="Buscar palabra clave" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-11 pl-9" value={busqueda.q ?? ""} onChange={(e) => onCambiar({ q: e.target.value === "" ? undefined : e.target.value })} />
              </div>
              {puedeEscribir && seleccionVisible.length > 0 ? (
                <Confirmar
                  etiqueta={`Quitar ${seleccionVisible.length} ${seleccionVisible.length === 1 ? "seleccionada" : "seleccionadas"}`}
                  peligro
                  icono={<Trash2 className="size-4" aria-hidden="true" />}
                  titulo="Quitar las palabras clave seleccionadas"
                  descripcion="Dejan de leerse sus posiciones y no se cobra más por ellas. El historial se conserva."
                  accion="Quitar"
                  pendiente={quitar.isPending}
                  onConfirmar={() => quitar.mutate(seleccionVisible)}
                />
              ) : null}
              <a href={csv} download className="ml-auto inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-campo px-3 text-sm font-medium hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foco">
                <Download className="size-4" aria-hidden="true" />
                Exportar CSV
              </a>
            </div>
            {filas.length === 0 ? (
              <EstadoVacio titulo={busqueda.q ? "Ninguna palabra clave coincide" : `Ninguna palabra clave en ${ETIQUETA_DISPOSITIVO[dispositivo]?.toLowerCase()}`}>
                {busqueda.q ? "Prueba con otra búsqueda." : total(otroDispositivo) > 0 ? `Activa el ${ETIQUETA_DISPOSITIVO[dispositivo]?.toLowerCase()} desde la pestaña ${ETIQUETA_DISPOSITIVO[otroDispositivo]}, en la palabra que quieras seguir también ahí.` : "Añade palabras clave para empezar."}
              </EstadoVacio>
            ) : (
              <PalabrasTabla
                siteId={siteId}
                filas={filas}
                orden={busqueda.orden}
                sentido={busqueda.sentido}
                onOrden={ordenar}
                seleccion={seleccion}
                onSeleccion={alternar}
                onTodas={(m) => setSeleccion(m ? new Set(filas.map((f) => f.id)) : new Set())}
                puedeEscribir={puedeEscribir}
                compromiso={datos.compromiso}
                posicionesApagada={datos.frescura?.estado === "apagada"}
                elegida={elegida?.id}
                onElegir={(id) => onCambiar({ palabra: slugs.get(id) === busqueda.palabra ? undefined : slugs.get(id) })}
              />
            )}
          </div>
        </>
      )}
      {elegida ? <ChartLine titulo={`Posición de «${elegida.datosExternos.keyword}» (${ETIQUETA_DISPOSITIVO[elegida.device]?.toLowerCase()}, menor es mejor)`} series={serie} altura={220} /> : null}
    </div>
  );
}
