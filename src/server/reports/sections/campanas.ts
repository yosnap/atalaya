import type { ReportSectionView } from "../../../shared/report-view-schema";
import { addDays } from "../../../shared/sync-schema";
import { campaignsOverview } from "../../campaigns/read-model";
import { actualizadoEl, peorFrescura, textoExterno, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "campanas" }>;

const DIA_MS = 86_400_000;

/** Sección de campañas en euros; el gasto sin tipo de cambio sale como `null` y marcado, nunca como 0.
 *  Con el periodo inmediatamente anterior con los mismos criterios; sin campañas en el periodo previo, `null`. */
export async function composeCampanas(c: SectionContext): Promise<Vista | undefined> {
  const n = Math.round((Date.parse(`${c.rango.hasta}T00:00:00Z`) - Date.parse(`${c.rango.desde}T00:00:00Z`)) / DIA_MS) + 1;
  const [r, rAnt] = await Promise.all([
    campaignsOverview(c.data, c.siteId, { from: c.rango.desde, to: c.rango.hasta }),
    campaignsOverview(c.data, c.siteId, { from: addDays(c.rango.desde, -n), to: addDays(c.rango.desde, -1) }),
  ]);
  if (!r.moduleActive) return undefined;
  const frescura = peorFrescura(Object.values(r.freshness));
  const sinTipo = r.totals.unconverted.length > 0;
  const anterior: Vista["anterior"] = (() => {
    if (!rAnt.moduleActive || rAnt.campaigns.items.length === 0) return null;
    const sinTipoAnterior = rAnt.totals.unconverted.length > 0;
    return {
      gasto: sinTipoAnterior ? null : rAnt.totals.kpis.spend,
      clics: rAnt.totals.kpis.clicks,
      conversiones: rAnt.totals.kpis.conversions,
      cpa: sinTipoAnterior ? null : rAnt.totals.kpis.cpa,
      roas: sinTipoAnterior ? null : rAnt.totals.kpis.roas,
    };
  })();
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
    anterior,
    campanas: r.campaigns.items.slice(0, 10).map((l) => ({ plataforma: l.platform, nombre: textoExterno(l.name), gasto: l.eur.spend, conversiones: l.kpis.conversions })),
  };
}
