import { formatearValor } from "@/components/chart-line-data";
import type { DesgloseUi } from "@/shared/analiticas";

/** Tablas de desgloses del periodo. Los valores de dimensión vienen de fuera: se pintan siempre como texto. */
export function Desgloses({ desgloses }: { desgloses: DesgloseUi[] }) {
  if (desgloses.length === 0) return <p className="text-tenue">Esta fuente no tiene desgloses en el periodo.</p>;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {desgloses.map((d) => (
        <div key={d.clave} className="overflow-x-auto border-t border-linea first:border-t-0 lg:[&:nth-child(2)]:border-t-0">
          <table className="tabla-densa border-collapse text-left">
            <caption className="px-3 pt-3 pb-1 text-left text-sm font-semibold">{d.etiqueta}</caption>
            <thead>
              <tr>
                <th scope="col">{d.etiqueta}</th>
                {d.columnas.map((c) => (
                  <th key={c.metric} scope="col" className="text-right">{c.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.filas.map((f) => (
                <tr key={f.valor}>
                  <th scope="row" className="max-w-64 font-normal break-words">{f.valor || "(sin valor)"}</th>
                  {d.columnas.map((c) => (
                    <td key={c.metric} className="text-right font-mono">{formatearValor(f.valores[c.metric])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
