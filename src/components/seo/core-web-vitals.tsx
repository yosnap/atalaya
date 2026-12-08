import { Link } from "@tanstack/react-router";
import type { CwvSeoUi } from "@/server/ui/seo-functions";
import { Frescura } from "./frescura";
import { EstadoVacio } from "./dato";
import { ETIQUETA_DISPOSITIVO, formatearDecimal, formatearDia, formatearEntero } from "./formato";

/** Umbrales oficiales de Core Web Vitals: bueno hasta el primero, mejorable hasta el segundo. */
const UMBRALES = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] } as const;

function veredicto(clave: keyof typeof UMBRALES, valor: number | null): string {
  if (valor === null) return "Sin dato";
  const [bueno, mejorable] = UMBRALES[clave];
  return valor <= bueno ? "Bueno" : valor <= mejorable ? "Mejorable" : "Deficiente";
}

function Medida({ nombre, clave, valor, unidad }: { nombre: string; clave: keyof typeof UMBRALES; valor: number | null; unidad: string }) {
  return (
    <div>
      <dt className="text-tenue">{nombre}</dt>
      <dd className="text-2xl font-semibold">{valor === null ? "Sin dato" : `${clave === "cls" ? formatearDecimal(valor) : formatearEntero(valor)}${unidad}`}</dd>
      <dd className="text-tenue">{veredicto(clave, valor)}</dd>
    </div>
  );
}

const ETIQUETAS_LAB: Record<string, string> = { lab_lcp: "LCP (ms)", lab_cls: "CLS", lab_tbt: "TBT (ms)", lab_fcp: "FCP (ms)", lab_si: "Índice de velocidad (ms)", lab_rendimiento: "Rendimiento (0 a 100)" };

/** Core Web Vitals del origen (CrUX, percentil 75) y medidas de laboratorio de PageSpeed por página. */
export function CoreWebVitalsSeo({ datos }: { datos: CwvSeoUi }) {
  if (datos.campo.length === 0 && datos.laboratorio.length === 0) {
    if (!datos.claveGoogle) {
      return (
        <EstadoVacio titulo="Falta la clave de Google">
          Core Web Vitals (CrUX) y PageSpeed se leen con una clave de Google Cloud que se configura en{" "}
          <Link to="/integraciones/google" className="underline underline-offset-4 hover:text-texto">Integraciones</Link>. Sin ella no se hace ninguna petición.
        </EstadoVacio>
      );
    }
    return <EstadoVacio titulo="Sin datos de Core Web Vitals">Se leen cada día con la lectura diaria del SEO. Si la web tiene poco tráfico, Google puede no tener datos suficientes del origen.</EstadoVacio>;
  }
  const metricasLab = [...new Set(datos.laboratorio.flatMap((p) => Object.keys(p.metrics)))].sort();
  return (
    <div className="flex flex-col gap-8">
      <Frescura fuente="Core Web Vitals" estado={datos.frescura} />
      <section aria-labelledby="titulo-campo" className="flex flex-col gap-3">
        <h3 id="titulo-campo" className="text-base font-semibold">Datos de campo del origen (CrUX, percentil 75)</h3>
        {datos.campo.length === 0 ? <p className="text-tenue">Google no tiene datos de campo de este origen todavía.</p> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          {datos.campo.map((c) => (
            <div key={c.device} className="tarjeta p-4">
              <p className="font-semibold">{ETIQUETA_DISPOSITIVO[c.device] ?? c.device}</p>
              <p className="text-tenue">Última lectura: {formatearDia(c.date)}</p>
              <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                <Medida nombre="LCP" clave="lcp" valor={c.lcp} unidad=" ms" />
                <Medida nombre="INP" clave="inp" valor={c.inp} unidad=" ms" />
                <Medida nombre="CLS" clave="cls" valor={c.cls} unidad="" />
              </dl>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="titulo-lab" className="flex flex-col gap-3">
        <h3 id="titulo-lab" className="text-base font-semibold">Medidas de laboratorio (PageSpeed)</h3>
        {datos.laboratorio.length === 0 ? (
          <p className="text-tenue">Todavía no hay medidas de laboratorio.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-linea text-tenue">
                  <th scope="col" className="py-2 pr-3 font-medium">Página</th>
                  {metricasLab.map((m) => (
                    <th key={m} scope="col" className="px-3 py-2 text-right font-medium">{ETIQUETAS_LAB[m] ?? m}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {datos.laboratorio.map((p) => (
                  <tr key={p.datosExternos.url} className="border-b border-linea">
                    <th scope="row" className="max-w-[24rem] truncate py-2 pr-3 font-normal" title={p.datosExternos.url}>{p.datosExternos.url}</th>
                    {metricasLab.map((m) => (
                      <td key={m} className="px-3 py-2 text-right tabular-nums">{p.metrics[m] === undefined ? "Sin dato" : formatearDecimal(p.metrics[m])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
