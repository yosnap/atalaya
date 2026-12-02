import { InlineNotice } from "@/components/inline-notice";
import { EstadoVacio } from "@/components/seo/dato";
import { formatearDecimal, formatearEntero } from "./formato";

interface Trafico {
  source: string;
  medium: string;
  campaign: string;
  sessions: number;
  conversions: number;
  revenue: number;
}
interface Fila {
  campaignId: string;
  externalId: string;
  sessions: number;
  conversions: number;
  revenue: number;
  datosExternos: { traffic: Trafico[] };
}
interface Cruce {
  ga4Active: boolean;
  matched: Fila[];
  unmatched: { datosExternos: Trafico[] } | Trafico[];
  warnings: string[];
}

function Tabla({ titulo, filas }: { titulo: string; filas: Trafico[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-linea">
      <table className="w-full min-w-[34rem] text-left">
        <caption className="sr-only">{titulo}</caption>
        <thead className="bg-panel text-tenue">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Origen / medio</th>
            <th scope="col" className="px-3 py-2 font-medium">Campaña (UTM)</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Sesiones</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Conversiones</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={`${f.source}|${f.medium}|${f.campaign}`} className="border-t border-linea">
              <td className="px-3 py-2">{f.source} / {f.medium}</td>
              <td className="px-3 py-2">{f.campaign}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(f.sessions)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatearDecimal(f.conversions)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tráfico de GA4 cruzado con campañas por UTM. Lo que no casa se enseña aparte y nunca se reparte. */
export function CruceGa4({ cruce }: { cruce: Cruce | null }) {
  if (!cruce) return <EstadoVacio titulo="Sin cruce">No hay datos de campañas con los que cruzar el tráfico de GA4.</EstadoVacio>;
  const sinCruzar = Array.isArray(cruce.unmatched) ? cruce.unmatched : cruce.unmatched.datosExternos;
  return (
    <div className="flex flex-col gap-4">
      {cruce.warnings.map((w) => (
        <InlineNotice key={w} nivel="info">{w}</InlineNotice>
      ))}
      {!cruce.ga4Active ? null : (
        <>
          <h2 className="text-lg font-semibold">Tráfico que casa con una campaña</h2>
          {cruce.matched.length === 0 ? <EstadoVacio titulo="Ninguna campaña casa con GA4">Ninguna combinación de UTM coincide con el nombre de una campaña en este periodo.</EstadoVacio> : <Tabla titulo="Tráfico de GA4 cruzado con campañas" filas={cruce.matched.flatMap((m) => m.datosExternos.traffic)} />}
          {sinCruzar.length > 0 ? (
            <>
              <h2 className="text-lg font-semibold">Sin cruzar</h2>
              <Tabla titulo="Tráfico de GA4 sin campaña asociada" filas={sinCruzar} />
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
