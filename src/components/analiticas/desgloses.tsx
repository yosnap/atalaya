import { formatearValor } from "@/components/chart-line-data";
import type { DesgloseUi } from "@/shared/analiticas";

/** Tablas de desgloses del periodo. Los valores de dimensión vienen de fuera: se pintan siempre como texto. */
export function Desgloses({ desgloses }: { desgloses: DesgloseUi[] }) {
  if (desgloses.length === 0) return <p className="text-tenue">Esta fuente no tiene desgloses en el periodo.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {desgloses.map((d) => (
        <div key={d.clave} className="overflow-x-auto rounded-md border border-linea bg-panel">
          <table className="w-full border-collapse text-left">
            <caption className="px-3 pt-3 pb-1 text-left text-lg font-semibold">{d.etiqueta}</caption>
            <thead>
              <tr className="border-b border-linea-fuerte text-xs tracking-[0.08em] text-tenue uppercase">
                <th scope="col" className="px-3 py-2 font-medium">{d.etiqueta}</th>
                {d.columnas.map((c) => (
                  <th key={c.metric} scope="col" className="px-3 py-2 text-right font-medium">{c.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.filas.map((f) => (
                <tr key={f.valor} className="border-t border-linea">
                  <th scope="row" className="max-w-64 px-3 py-2 font-normal break-words">{f.valor || "(sin valor)"}</th>
                  {d.columnas.map((c) => (
                    <td key={c.metric} className="px-3 py-2 text-right font-mono">{formatearValor(f.valores[c.metric])}</td>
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
