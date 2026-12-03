import { FreshnessBadge } from "@/components/freshness-badge";
import { Dato } from "@/components/seo/dato";
import type { FreshnessState } from "@/server/sync/freshness";
import { ETIQUETA_ESTADO_CAMPANA, ETIQUETA_PLATAFORMA } from "@/shared/campanas-ui";
import type { AdPlatform } from "@/shared/campaigns";
import { formatearFecha } from "@/lib/format";
import { formatearDecimal, formatearDinero, formatearEntero, formatearEuros, formatearPorcentaje, formatearRoas } from "./formato";
import { SeriesCampanas } from "./series-campanas";
import { PendientesEscritura, ProponerCambio } from "./pendientes-escritura";

interface Detalle {
  campaign: { externalId: string; platform: AdPlatform; status: string | null; currency: string; timeZone: string; datosExternos: { name: string } };
  kpis: { spend: number; impressions: number; clicks: number; ctr: number | null; cpc: number | null; conversions: number; cpa: number | null; conversionValue: number; roas: number | null } | null;
  eur: { spend: number | null; unconverted: boolean; rateDate?: string | null } | null;
  series: { date: string; spendEur: number | null; unconverted: boolean; conversions: number }[];
  freshness: Record<string, { ultimoDia: string | null; estado: string }>;
}

/** Una campaña: cifras en la moneda de la cuenta, gasto en euros (si hay tipo de cambio) y serie diaria. */
export function DetalleCampana({ detalle, siteId }: { detalle: Detalle; siteId: string }) {
  const c = detalle.campaign;
  const k = detalle.kpis ?? { spend: 0, impressions: 0, clicks: 0, ctr: null, cpc: null, conversions: 0, cpa: null, conversionValue: 0, roas: null };
  const frescura = detalle.freshness[c.platform];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold">{c.datosExternos.name}</h2>
        <p className="text-tenue">
          {ETIQUETA_PLATAFORMA[c.platform]} · {c.status ? (ETIQUETA_ESTADO_CAMPANA[c.status] ?? c.status) : "Sin estado"} · cuenta en <span className="font-mono">{c.currency}</span>, día en <span className="font-mono">{c.timeZone}</span>
        </p>
        {frescura ? <FreshnessBadge className="mt-1" estado={frescura.estado as FreshnessState} ultimoDia={frescura.ultimoDia} /> : null}
        {c.platform === "google_ads" || c.platform === "meta_ads" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <ProponerCambio siteId={siteId} plataforma={c.platform === "google_ads" ? "google_ads" : "meta"} target={c.externalId} accion={c.status === "PAUSED" ? "reactivar" : "pausar"} />
          </div>
        ) : null}
      </div>
      <PendientesEscritura siteId={siteId} />
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo={`Gasto (${c.currency})`}>{formatearDinero(k.spend, c.currency)}</Dato>
        <Dato titulo="Gasto (EUR)" nota={detalle.eur?.unconverted ? "Falta tipo de cambio: no se suma" : detalle.eur?.rateDate ? `Tipo del ${formatearFecha(detalle.eur.rateDate)}` : undefined}>{formatearEuros(detalle.eur?.spend ?? null, detalle.eur?.unconverted ?? false)}</Dato>
        <Dato titulo="Impresiones">{formatearEntero(k.impressions)}</Dato>
        <Dato titulo="Clics" nota={`CTR ${formatearPorcentaje(k.ctr)}`}>{formatearEntero(k.clicks)}</Dato>
        <Dato titulo="CPC">{formatearDinero(k.cpc, c.currency)}</Dato>
        <Dato titulo="Conversiones">{formatearDecimal(k.conversions)}</Dato>
        <Dato titulo="CPA" nota={k.conversions === 0 ? "Sin conversiones: no hay CPA" : undefined}>{k.conversions === 0 ? "Sin dato" : formatearDinero(k.cpa, c.currency)}</Dato>
        <Dato titulo="ROAS">{formatearRoas(k.roas)}</Dato>
      </dl>
      <SeriesCampanas series={detalle.series} baseDia={c.timeZone} />
    </div>
  );
}
