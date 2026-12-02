import type { WorkspaceData } from "../db";
import type { AdAccountRow } from "../db/repositories/ad-accounts";
import type { createFxRatesRepository } from "../db/repositories/fx-rates";
import { REPORTING_CURRENCY, type AdPlatform } from "../../shared/campaigns";
import type { CampaignDayFigure, RateLookup } from "./kpis";

type FxRepository = Pick<ReturnType<typeof createFxRatesRepository>, "ratesForDay">;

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

/** Tipos del BCE de cada día y moneda que hacen falta para convertir esas cifras. */
export async function loadRateLookup(fx: FxRepository, figuras: Pick<CampaignDayFigure, "date" | "currency">[]): Promise<RateLookup> {
  const porDia = new Map<string, Set<string>>();
  for (const f of figuras) if (f.currency !== REPORTING_CURRENCY) (porDia.get(f.date) ?? porDia.set(f.date, new Set()).get(f.date)!).add(f.currency);
  const tipos = new Map<string, string>();
  for (const [dia, monedas] of porDia) for (const [moneda, tipo] of await fx.ratesForDay(dia, [...monedas])) tipos.set(`${dia}:${moneda}`, tipo);
  return (date, currency) => tipos.get(`${date}:${currency}`);
}
