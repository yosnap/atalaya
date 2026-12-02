import type { WorkspaceData } from "../db";
import type { AdAccountRow } from "../db/repositories/ad-accounts";
import type { createFxRatesRepository } from "../db/repositories/fx-rates";
import { REPORTING_CURRENCY, type AdPlatform } from "../../shared/campaigns";
import { addDays } from "../../shared/sync-schema";
import type { CampaignDayFigure, RateLookup } from "./kpis";

type FxRepository = Pick<ReturnType<typeof createFxRatesRepository>, "ratesBetween">;

export interface CampaignFigures {
  moduleActive: boolean;
  /** Cuenta ligada a la web en cada plataforma. */
  accounts: AdAccountRow[];
  /** Cifras diarias por campaña (`externalId`), cada una en la moneda de su cuenta. */
  rows: (CampaignDayFigure & { externalId: string })[];
}

/** Cifras diarias de las campañas de una web en un rango, de las cuentas activas ligadas a ella. */
export async function loadCampaignFigures(data: WorkspaceData, siteId: string, range: { from: string; to: string }, platform?: AdPlatform): Promise<CampaignFigures> {
  if (!(await data.modules.isActive("campanas", siteId))) return { moduleActive: false, accounts: [], rows: [] };
  const cuentas = (await data.adAccounts.list(platform)).filter((c) => c.siteId === siteId && c.status === "activa");
  const rows: CampaignFigures["rows"] = [];
  for (const cuenta of cuentas) {
    const lectura = await data.metrics.query({ siteId, module: "campanas", source: cuenta.platform, from: range.from, to: range.to });
    const porClave = new Map<string, CampaignFigures["rows"][number]>();
    for (const p of lectura.rows) {
      if (p.dimensionKey !== "campaign") continue;
      const clave = `${p.dimensionValue}|${p.date}`;
      const f = porClave.get(clave) ?? { platform: cuenta.platform, currency: cuenta.currencyCode, date: p.date, externalId: p.dimensionValue, gasto: 0, impresiones: 0, clics: 0, conversiones: 0, valorConversiones: 0 };
      if (p.metric === "gasto") f.gasto = p.value;
      else if (p.metric === "impresiones") f.impresiones = p.value;
      else if (p.metric === "clics") f.clics = p.value;
      else if (p.metric === "conversiones") f.conversiones = p.value;
      else if (p.metric === "valor_conversiones") f.valorConversiones = p.value;
      porClave.set(clave, f);
    }
    rows.push(...porClave.values());
  }
  return { moduleActive: true, accounts: cuentas, rows };
}

/** Antigüedad máxima del último tipo publicado que se usa en fines de semana y festivos. */
export const MAX_RATE_AGE_DAYS = 7;

/**
 * Tipos del BCE para convertir esas cifras. Si un día no tiene tipo (fin de semana o festivo), se usa el último
 * publicado, que no puede tener más de `MAX_RATE_AGE_DAYS` días; si es más antiguo, no hay tipo y la cifra queda
 * sin convertir. El resultado lleva la fecha del tipo para marcarlo en los datos y en la interfaz.
 */
export async function loadRateLookup(fx: FxRepository, figuras: Pick<CampaignDayFigure, "date" | "currency">[]): Promise<RateLookup> {
  const monedas = new Set<string>();
  let desde = "";
  let hasta = "";
  for (const f of figuras) {
    if (f.currency === REPORTING_CURRENCY) continue;
    monedas.add(f.currency);
    if (desde === "" || f.date < desde) desde = f.date;
    if (f.date > hasta) hasta = f.date;
  }
  if (monedas.size === 0) return () => undefined;
  const filas = await fx.ratesBetween(addDays(desde, -MAX_RATE_AGE_DAYS), hasta, [...monedas]);
  const porMoneda = new Map<string, { rateDate: string; rate: string }[]>();
  for (const fila of filas) (porMoneda.get(fila.currencyCode) ?? porMoneda.set(fila.currencyCode, []).get(fila.currencyCode)!).push({ rateDate: fila.rateDate, rate: fila.eurRate });
  for (const lista of porMoneda.values()) lista.sort((a, b) => (a.rateDate < b.rateDate ? 1 : -1));
  return (date, currency) => {
    const limite = addDays(date, -MAX_RATE_AGE_DAYS);
    const tipo = porMoneda.get(currency)?.find((t) => t.rateDate <= date);
    return tipo && tipo.rateDate >= limite ? tipo : undefined;
  };
}
