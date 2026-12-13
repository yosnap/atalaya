import { ArrowDown, ArrowUp, ArrowUpDown, TriangleAlert } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { FilaRango } from "@/server/seo/ranks-view";
import type { CompromisoRangosUi, OrdenRangos } from "@/shared/rangos-ui";
import { Button } from "@/components/ui/button";
import { formatearDecimal, formatearDia } from "./formato";
import { RangosActivar } from "./rangos-activar";
import { RangosSparkline } from "./rangos-sparkline";

const TEXTO_CAMBIO: Record<FilaRango["cambio"]["tipo"], string> = { mejora: "Sube", empeora: "Baja", igual: "Igual", entra: "Entra en el top 20", sale: "Sale del top 20", sin_datos: "Sin dato" };

function Cambio({ fila }: { fila: FilaRango }) {
  const { tipo, delta } = fila.cambio;
  const detalle = delta === null ? TEXTO_CAMBIO[tipo] : tipo === "igual" ? "Igual" : `${TEXTO_CAMBIO[tipo]} ${formatearDecimal(Math.abs(delta))}`;
  const color = tipo === "mejora" || tipo === "entra" ? "text-positivo" : tipo === "empeora" || tipo === "sale" ? "text-error" : "text-tenue";
  return <span className={color}>{detalle}</span>;
}

function Url({ fila }: { fila: FilaRango }) {
  if (!fila.url) return <span className="text-tenue">Sin URL</span>;
  let ruta = fila.url;
  try {
    const u = new URL(fila.url);
    ruta = `${u.pathname}${u.search}` || "/";
  } catch {
    // La URL viene de fuera: si no se puede leer se muestra tal cual, como texto.
  }
  return (
    <span className="flex flex-col gap-0.5">
      <span className="break-all" title={fila.url}>{ruta}</span>
      {fila.urlCambiada ? (
        <span className="inline-flex items-center gap-1 text-ambar-texto">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          <span>Ha cambiado de URL: posible canibalización{fila.urlAnterior ? ` (antes ${fila.urlAnterior})` : ""}</span>
        </span>
      ) : null}
    </span>
  );
}

function Encabezado({ etiqueta, orden, actual, sentido, onOrden, derecha }: { etiqueta: string; orden: OrdenRangos; actual: OrdenRangos; sentido: "asc" | "desc"; onOrden: (o: OrdenRangos) => void; derecha?: boolean }) {
  const activa = orden === actual;
  const Icono = !activa ? ArrowUpDown : sentido === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={activa ? (sentido === "asc" ? "ascending" : "descending") : "none"} className={`px-3 py-2 font-medium ${derecha ? "text-right" : ""}`}>
      <button type="button" onClick={() => onOrden(orden)} className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foco">
        {etiqueta}
        <Icono className="size-3.5" aria-hidden="true" />
      </button>
    </th>
  );
}

interface Propiedades {
  siteId: string;
  filas: FilaRango[];
  orden: OrdenRangos;
  sentido: "asc" | "desc";
  onOrden: (o: OrdenRangos) => void;
  seleccion: ReadonlySet<string>;
  onSeleccion: (id: string, marcada: boolean) => void;
  onTodas: (marcada: boolean) => void;
  puedeEscribir: boolean;
  compromiso: CompromisoRangosUi;
  posicionesApagada?: boolean;
  elegida: string | undefined;
  onElegir: (id: string) => void;
}

/** Tabla del rastreador de rangos de un dispositivo: selección múltiple, orden por columna y estado de cada palabra. */
export function PalabrasTabla({ siteId, filas, orden, sentido, onOrden, seleccion, onSeleccion, onTodas, puedeEscribir, compromiso, posicionesApagada = false, elegida, onElegir }: Propiedades) {
  const todas = filas.length > 0 && filas.every((f) => seleccion.has(f.id));
  const alguna = filas.some((f) => seleccion.has(f.id));
  return (
    <div className="overflow-x-auto">
      <table className="tabla-densa w-full text-left">
        <caption className="sr-only">Palabras clave con su posición, cambio, tendencia, rasgos de la SERP y URL que posiciona</caption>
        <thead>
          <tr className="border-b border-linea text-tenue">
            {puedeEscribir ? (
              <th scope="col" className="w-11 py-2 pr-1">
                <Checkbox aria-label="Seleccionar todas las palabras clave de la lista" checked={todas} indeterminate={alguna && !todas} onCheckedChange={(c) => onTodas(c === true)} />
              </th>
            ) : null}
            <Encabezado etiqueta="Palabra clave" orden="palabra" actual={orden} sentido={sentido} onOrden={onOrden} />
            <th scope="col" className="px-3 py-2 font-medium">Mercado</th>
            <Encabezado etiqueta="Posición" orden="posicion" actual={orden} sentido={sentido} onOrden={onOrden} derecha />
            <Encabezado etiqueta="Cambio" orden="cambio" actual={orden} sentido={sentido} onOrden={onOrden} derecha />
            <th scope="col" className="px-3 py-2 font-medium">Tendencia</th>
            <th scope="col" className="px-3 py-2 font-medium"><abbr title="Rasgos de la página de resultados">SF</abbr></th>
            <th scope="col" className="px-3 py-2 font-medium"><abbr title="Vista general de IA de Google">AIO</abbr></th>
            <th scope="col" className="px-3 py-2 font-medium">Clasificación URL</th>
            <Encabezado etiqueta="Último análisis" orden="analizado" actual={orden} sentido={sentido} onOrden={onOrden} />
            <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id} className="border-b border-linea">
              {puedeEscribir ? (
                <td className="py-2 pr-1">
                  <Checkbox aria-label={`Seleccionar ${f.keyword}`} checked={seleccion.has(f.id)} onCheckedChange={(c) => onSeleccion(f.id, c === true)} />
                </td>
              ) : null}
              <th scope="row" className="px-3 py-2 font-normal"><span className="break-all">{f.keyword}</span></th>
              <td className="px-3 py-2 text-tenue">{f.mercado}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {f.ultimoAnalizado === null ? "Sin lectura" : f.posicion === null ? "Sin posición" : formatearDecimal(f.posicion)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums"><Cambio fila={f} /></td>
              <td className="px-3 py-2"><RangosSparkline tendencia={f.tendencia} /></td>
              <td className="px-3 py-2">{f.tieneSf ? <span title={f.rasgos.join(", ")}>Sí<span className="sr-only">: {f.rasgos.join(", ")}</span></span> : <span className="text-tenue">No</span>}</td>
              <td className="px-3 py-2">{f.tieneAio ? "Sí" : <span className="text-tenue">No</span>}</td>
              <td className="max-w-64 px-3 py-2"><Url fila={f} /></td>
              <td className="px-3 py-2 tabular-nums">{f.ultimoAnalizado ? formatearDia(f.ultimoAnalizado) : <span className="text-tenue">Nunca</span>}</td>
              <td className="py-2 pl-3">
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="secondary" size="sm" aria-pressed={elegida === f.id} aria-label={`Ver la evolución de ${f.keyword}`} onClick={() => onElegir(f.id)}>Evolución</Button>
                  {puedeEscribir && !f.otroDispositivoActivo ? (
                    <RangosActivar siteId={siteId} keywordId={f.id} palabra={f.keyword} destino={f.device === "movil" ? "escritorio" : "movil"} compromiso={compromiso} apagada={posicionesApagada} />
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
