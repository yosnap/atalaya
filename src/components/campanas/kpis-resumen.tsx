import { InlineNotice } from "@/components/inline-notice";
import { Dato } from "@/components/seo/dato";
import { formatearDecimal, formatearEntero, formatearEuros, formatearPorcentaje, formatearRoas } from "./formato";

interface KpisEur {
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number | null;
  cpc: number | null;
  conversions: number;
  cpa: number | null;
  conversionValue: number;
  roas: number | null;
}

/** Totales en euros. Lo que no tiene tipo de cambio sale marcado y nunca se suma. */
export function KpisResumen({ kpis, sinConvertir, avisos }: { kpis: KpisEur; sinConvertir: { currency: string; days: string[] }[]; avisos: string[] }) {
  const parcial = sinConvertir.length > 0;
  return (
    <section aria-labelledby="kpis-titulo" className="flex flex-col gap-3">
      <h2 id="kpis-titulo" className="text-lg font-semibold">Totales en euros</h2>
      {parcial ? (
        <InlineNotice nivel="aviso" title="Hay gasto sin convertir">
          <p>
            No hay tipo de cambio del BCE para {sinConvertir.map((s) => `${s.currency} (${s.days.length} día/s)`).join(", ")}. Ese gasto no entra en los totales en euros: el gasto, el CPA y el ROAS
            de abajo cubren solo lo convertible.
          </p>
        </InlineNotice>
      ) : null}
      {avisos.filter((a) => !a.startsWith("Sin tipo de cambio")).map((a) => (
        <InlineNotice key={a} nivel="info">{a}</InlineNotice>
      ))}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo="Gasto" nota={parcial ? "Parcial: falta tipo de cambio" : undefined}>{formatearEuros(kpis.spend)}</Dato>
        <Dato titulo="Impresiones">{formatearEntero(kpis.impressions)}</Dato>
        <Dato titulo="Clics" nota={`CTR ${formatearPorcentaje(kpis.ctr)}`}>{formatearEntero(kpis.clicks)}</Dato>
        <Dato titulo="CPC">{formatearEuros(kpis.cpc)}</Dato>
        <Dato titulo="Conversiones">{formatearDecimal(kpis.conversions)}</Dato>
        <Dato titulo="CPA" nota={kpis.conversions === 0 ? "Sin conversiones: no hay CPA" : undefined}>{formatearEuros(kpis.cpa)}</Dato>
        <Dato titulo="Valor de conversión">{formatearEuros(kpis.conversionValue)}</Dato>
        <Dato titulo="ROAS">{formatearRoas(kpis.roas)}</Dato>
      </dl>
    </section>
  );
}
