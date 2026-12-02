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
    <figure className="m-0">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-lg font-semibold">{titulo}</span>
        <span className="text-xs text-tenue">
          Día según <span className="font-mono">{bases[0]}</span>
        </span>
      </figcaption>
      <div className="rounded-md border border-linea bg-panel p-2">
        <Suspense fallback={<Skeleton className="w-full" style={{ height: altura }} />}>
          <Lienzo titulo={titulo} series={series} anotaciones={anotaciones} unidad={unidad} altura={altura} color={color} />
        </Suspense>
      </div>
      {series.some((s) => s.puntos.some((p) => p.incompleto)) ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-tenue">
          <svg width="24" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="24" y2="4" stroke={color} strokeWidth="2" strokeDasharray="6 5" />
          </svg>
          Línea discontinua: día incompleto
        </p>
      ) : null}
      {series.length > 1 ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-tenue" aria-label="Series">
          {series.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <svg width="24" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="24" y2="4" stroke={i === 0 ? color : ["var(--tenue)", "var(--linea-fuerte)"][(i - 1) % 2]} strokeWidth="2" strokeDasharray={i === 0 ? undefined : "2 3"} />
              </svg>
              {s.nombre}
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="ghost" size="sm" className="mt-2" aria-expanded={tabla} aria-controls={idTabla} onClick={() => setTabla((v) => !v)}>
        <Table2 aria-hidden="true" />
        {tabla ? "Ocultar tabla" : "Ver como tabla"}
      </Button>
      <div id={idTabla} hidden={!tabla} tabIndex={tabla ? 0 : undefined} role="region" aria-label={`${titulo}: tabla de valores`} className="mt-2 max-h-80 overflow-auto rounded-md border border-linea bg-panel">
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
