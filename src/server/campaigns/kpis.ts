import { REPORTING_CURRENCY } from "../../shared/campaigns";
import { fromMicros, parseRate, ratio, toEur, toMicros } from "./decimal";

/** Una cifra diaria de una campaña, en la moneda de su cuenta. */
export interface CampaignDayFigure {
  platform: string;
  currency: string;
  date: string;
  gasto: number;
  impresiones: number;
  clics: number;
  conversiones: number;
  valorConversiones: number;
}

export interface Kpis {
  spend: number;
  impressions: number;
  clicks: number;
  /** Clics entre impresiones, en porcentaje; `null` sin impresiones. */
  ctr: number | null;
  cpc: number | null;
  conversions: number;
  /** Gasto entre conversiones; `null` sin conversiones (nunca 0). */
  cpa: number | null;
  conversionValue: number;
  /** Valor de conversión entre gasto; `null` sin gasto. */
  roas: number | null;
}

export interface UnconvertedFigure {
  currency: string;
  /** Días sin tipo de cambio del BCE. */
  days: string[];
  /** Gasto original de esos días: se muestra, no se suma al total en euros. */
  originalSpend: number;
}

/** Días convertidos con el último tipo publicado, no con el de su propio día. */
export interface CarriedRate {
  currency: string;
  days: string[];
  /** Fecha del tipo usado (la más reciente si hay varias). */
  rateDate: string;
}

export interface KpiSummary {
  /** Totales por moneda original, sin convertir nada. */
  byCurrency: { currency: string; kpis: Kpis }[];
  /** Totales sumados solo en euros convertidos con el tipo del BCE de cada día. */
  eur: { currency: typeof REPORTING_CURRENCY; kpis: Kpis; unconverted: UnconvertedFigure[]; carriedRates: CarriedRate[] };
  warnings: string[];
}

interface Acumulado {
  gasto: bigint;
  impresiones: bigint;
  clics: bigint;
  conversiones: bigint;
  valor: bigint;
}
const vacio = (): Acumulado => ({ gasto: 0n, impresiones: 0n, clics: 0n, conversiones: 0n, valor: 0n });

function sumar(acc: Acumulado, f: { gasto: bigint; impresiones: bigint; clics: bigint; conversiones: bigint; valor: bigint }): void {
  acc.gasto += f.gasto;
  acc.impresiones += f.impresiones;
  acc.clics += f.clics;
  acc.conversiones += f.conversiones;
  acc.valor += f.valor;
}

/** KPIs de un acumulado. Un cociente sin denominador es `null`. */
function kpisOf(a: Acumulado): Kpis {
  return {
    spend: fromMicros(a.gasto),
    impressions: fromMicros(a.impresiones * 1_000_000n),
    clicks: fromMicros(a.clics * 1_000_000n),
    ctr: ratio(a.clics * 100n, a.impresiones),
    cpc: ratio(a.gasto, a.clics * 1_000_000n),
    conversions: fromMicros(a.conversiones),
    cpa: ratio(a.gasto, a.conversiones),
    conversionValue: fromMicros(a.valor),
    roas: ratio(a.valor, a.gasto),
  };
}

/** Tipo de cambio de un día y moneda (texto decimal, unidades por euro) o `undefined` si no existe. */
export type RateLookup = (date: string, currency: string) => string | RateHit | undefined;

/** Tipo con la fecha en que lo publicó el BCE; difiere del día de la cifra en fines de semana y festivos. */
export interface RateHit {
  rate: string;
  rateDate: string;
}

/**
 * Resume cifras diarias de campañas. Los recuentos (impresiones, clics, conversiones) no dependen de la
 * moneda y se suman siempre; el dinero se suma en euros solo con filas que tienen tipo del BCE de su día.
 * Lo que no tiene tipo queda marcado como sin convertir y nunca entra en la suma.
 */
export function summarizeKpis(figuras: CampaignDayFigure[], tipo: RateLookup): KpiSummary {
  const porMoneda = new Map<string, Acumulado>();
  const eur = vacio();
  const sinConvertir = new Map<string, { days: Set<string>; gasto: bigint }>();
  const arrastrados = new Map<string, { days: Set<string>; rateDate: string }>();
  for (const f of figuras) {
    const fila = { gasto: toMicros(f.gasto), impresiones: BigInt(Math.round(f.impresiones)), clics: BigInt(Math.round(f.clics)), conversiones: toMicros(f.conversiones), valor: toMicros(f.valorConversiones) };
    sumar(porMoneda.get(f.currency) ?? porMoneda.set(f.currency, vacio()).get(f.currency)!, fila);
    if (f.currency === REPORTING_CURRENCY) {
      sumar(eur, fila);
      continue;
    }
    const hallado = tipo(f.date, f.currency);
    const texto = typeof hallado === "string" || hallado === undefined ? hallado : hallado.rate;
    if (typeof hallado === "object" && hallado.rateDate !== f.date) {
      const ar = arrastrados.get(f.currency) ?? arrastrados.set(f.currency, { days: new Set(), rateDate: hallado.rateDate }).get(f.currency)!;
      ar.days.add(f.date);
      if (hallado.rateDate > ar.rateDate) ar.rateDate = hallado.rateDate;
    }
    if (texto === undefined) {
      const sc = sinConvertir.get(f.currency) ?? sinConvertir.set(f.currency, { days: new Set(), gasto: 0n }).get(f.currency)!;
      sc.days.add(f.date);
      sc.gasto += fila.gasto;
      continue;
    }
    const t = parseRate(texto);
    sumar(eur, { ...fila, gasto: toEur(fila.gasto, t), valor: toEur(fila.valor, t) });
  }
  const unconverted = [...sinConvertir].map(([currency, v]) => ({ currency, days: [...v.days].sort(), originalSpend: fromMicros(v.gasto) }));
  const carriedRates = [...arrastrados].map(([currency, v]) => ({ currency, days: [...v.days].sort(), rateDate: v.rateDate }));
  const warnings = carriedRates.map((c) => `Tipo del ${c.rateDate} para ${c.currency} en ${c.days.length} día(s) sin tipo propio (fin de semana o festivo).`);
  warnings.push(...unconverted.map((u) => `Sin tipo de cambio del BCE para ${u.currency} en ${u.days.length} día(s): ese gasto no se suma al total en euros.`));
  return {
    byCurrency: [...porMoneda].map(([currency, a]) => ({ currency, kpis: kpisOf(a) })).sort((a, b) => a.currency.localeCompare(b.currency)),
    eur: { currency: REPORTING_CURRENCY, kpis: kpisOf(eur), unconverted, carriedRates },
    warnings,
  };
}
