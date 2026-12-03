import type { ReportSectionView } from "../../../shared/report-view-schema";
import { campaignsOverview } from "../../campaigns/read-model";
import { actualizadoEl, peorFrescura, textoExterno, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "campanas" }>;

/** Sección de campañas en euros; el gasto sin tipo de cambio sale como `null` y marcado, nunca como 0. */
export async function composeCampanas(c: SectionContext): Promise<Vista | undefined> {
  const r = await campaignsOverview(c.data, c.siteId, { from: c.rango.desde, to: c.rango.hasta });
  if (!r.moduleActive) return undefined;
  const frescura = peorFrescura(Object.values(r.freshness));
  const sinTipo = r.totals.unconverted.length > 0;
  return {
    seccion: "campanas",
    actualizadoEl: actualizadoEl(frescura),
    frescura: vistaFrescura(frescura),
    moneda: "EUR",
    gasto: sinTipo ? null : r.totals.kpis.spend,
    clics: r.totals.kpis.clicks,
    conversiones: r.totals.kpis.conversions,
    cpa: sinTipo ? null : r.totals.kpis.cpa,
    roas: sinTipo ? null : r.totals.kpis.roas,
    sinConversionAEur: sinTipo,
    campanas: r.campaigns.items.slice(0, 10).map((l) => ({ plataforma: l.platform, nombre: textoExterno(l.name), gasto: l.eur.spend, conversiones: l.kpis.conversions })),
  };
}
