import { Table2 } from "lucide-react";
import { lazy, Suspense, useId, useState } from "react";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { basesDeDia, diaLargo, formatearValor, unirSeries, type AnotacionLinea, type SerieLinea } from "./chart-line-data";

export type { AnotacionLinea, PuntoSerie, SerieLinea } from "./chart-line-data";

// La librería de gráficas se carga solo cuando hay una gráfica que pintar.
const Lienzo = lazy(() => import("./chart-line-canvas"));

interface Propiedades {
  titulo: string;
  series: SerieLinea[];
  /** Marcas verticales en los días con anotación; también salen en la tabla alternativa. */
  anotaciones?: AnotacionLinea[];
  unidad?: string;
  /** Alto fijo del lienzo en píxeles. */
  altura?: number;
  /** Color de la serie principal; por defecto el del texto. */
  color?: string;
}

/**
 * Gráfica de líneas con tabla alternativa accesible («Ver como tabla»). Indica la base de día de su fuente y
 * se niega a mezclar series de bases distintas.
 */
export function ChartLine({ titulo, series, anotaciones = [], unidad, altura = 240, color = "var(--texto)" }: Propiedades) {
  const [tabla, setTabla] = useState(false);
  const idTabla = useId();
  const bases = basesDeDia(series);
  const hayDatos = series.some((s) => s.puntos.some((p) => p.valor !== null));

  if (bases.length > 1) {
    return (
      <InlineNotice nivel="aviso" title="Series con bases de día distintas">
        No se dibujan juntas las fuentes con distinto día de referencia ({bases.join(", ")}). Elige una sola fuente.
      </InlineNotice>
    );
  }
  if (!hayDatos) {
    return <p className="text-tenue">No hay datos en este periodo.</p>;
  }

  const filas = unirSeries(series);
  const notas = new Map(anotaciones.map((a) => [a.dia, a.texto]));
  return (
    <figure className="tarjeta m-0 flex flex-col">
      <figcaption className="tarjeta-cabecera">
        <div className="min-w-0">
          <span className="tarjeta-titulo">{titulo}</span>
          <p className="tarjeta-detalle">
            Día según <span className="font-mono">{bases[0]}</span>
          </p>
        </div>
      </figcaption>
      <div className="p-2">
        <Suspense fallback={<Skeleton className="w-full" style={{ height: altura }} />}>
          <Lienzo titulo={titulo} series={series} anotaciones={anotaciones} unidad={unidad} altura={altura} color={color} />
        </Suspense>
      </div>
      {series.some((s) => s.puntos.some((p) => p.incompleto)) ? (
        <p className="flex items-center gap-2 px-4 pb-3 text-xs text-tenue">
          <svg width="24" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="24" y2="4" stroke={color} strokeWidth="2" strokeDasharray="6 5" />
          </svg>
          Línea discontinua: día incompleto
        </p>
      ) : null}
      {series.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-4 pb-1 text-xs text-tenue" aria-label="Series">
          {series.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <svg width="24" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="24" y2="4" stroke={s.color ?? (i === 0 ? color : ["var(--tenue)", "var(--linea-fuerte)"][(i - 1) % 2])} strokeWidth="2" strokeDasharray={i === 0 || s.color ? undefined : "2 3"} />
              </svg>
              {s.nombre}
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="ghost" size="sm" className="mx-2 mb-2 self-start" aria-expanded={tabla} aria-controls={idTabla} onClick={() => setTabla((v) => !v)}>
        <Table2 aria-hidden="true" />
        {tabla ? "Ocultar tabla" : "Ver como tabla"}
      </Button>
      <div id={idTabla} hidden={!tabla} tabIndex={tabla ? 0 : undefined} role="region" aria-label={`${titulo}: tabla de valores`} className="m-2 mt-0 max-h-80 overflow-auto rounded-md border border-linea">
        {tabla ? (
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">{titulo}: valores por día</caption>
            <thead>
              <tr className="border-b border-linea-fuerte text-xs text-tenue">
                <th scope="col" className="px-3 py-2 font-medium">Día</th>
                {series.map((s) => (
                  <th key={s.id} scope="col" className="px-3 py-2 text-right font-medium">{s.nombre}</th>
                ))}
                {notas.size > 0 ? <th scope="col" className="px-3 py-2 font-medium">Anotación</th> : null}
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.dia} className="border-t border-linea">
                  <th scope="row" className="px-3 py-2 font-mono font-normal">{diaLargo(fila.dia)}</th>
                  {series.map((s) => (
                    <td key={s.id} className="px-3 py-2 text-right">{formatearValor(fila[s.id] as number | null | undefined, unidad)}</td>
                  ))}
                  {notas.size > 0 ? <td className="px-3 py-2">{notas.get(fila.dia) ?? ""}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </figure>
  );
}
