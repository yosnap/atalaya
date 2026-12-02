import { DayBasisChangedError, NotFoundError, TransientError } from "../../connectors/source-reader";
import type { SourceScope } from "../../connectors/source-reader";
import type { WorkspaceData } from "../../db";
import type { AdAccountRow } from "../../db/repositories/ad-accounts";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { CAMPAIGN_DIMENSION_KEY, CAMPAIGN_METRICS, EXTERNAL_ID_PATTERNS, adsDayBasis, type AdCampaignStatus, type AdPlatform } from "../../../shared/campaigns";
import { dayInZone } from "../../../shared/sync-schema";

/** Lo que un lector de anuncios necesita saber de la conexión y de su cuenta antes de pedir un día. */
export interface AdsDayContext {
  providerAccountId: string;
  account: AdAccountRow;
  externalId: string;
  dayBasis: string | null;
}

/** Conexión, cuenta publicitaria ligada y su identificador, comprobados dentro del espacio. */
export async function loadAdsContext(getData: (workspaceId: string) => WorkspaceData, platform: AdPlatform, scope: SourceScope<never>): Promise<AdsDayContext> {
  const data = getData(scope.workspaceId);
  const conexion = await data.connections.get(scope.connectionId);
  if (!conexion || conexion.siteId !== scope.siteId || !conexion.providerAccountId || !conexion.resourceId || !EXTERNAL_ID_PATTERNS[platform].test(conexion.resourceId)) {
    throw new NotFoundError("La conexión de la plataforma de anuncios no tiene una cuenta válida.");
  }
  const cuenta = await data.adAccounts.forSite(scope.siteId, platform);
  if (!cuenta || cuenta.externalId !== conexion.resourceId || cuenta.status !== "activa") throw new NotFoundError("La cuenta publicitaria ya no está ligada a esta web.");
  return { providerAccountId: conexion.providerAccountId, account: cuenta, externalId: conexion.resourceId, dayBasis: conexion.dayBasis };
}

/** Cambiar la zona o la moneda de una cuenta mezclaría días de bases distintas: se corta y hay que volver a ligarla. */
export function assertDayBasis(guardada: string | null, zona: string, moneda: string): void {
  if (guardada && guardada !== adsDayBasis(zona, moneda)) {
    throw new DayBasisChangedError("La zona horaria o la moneda de la cuenta han cambiado: vuelve a ligarla para no mezclar días de bases distintas.");
  }
}

/** El día en curso de la cuenta no está completo: se aplaza en lugar de guardar un valor parcial. */
export function assertDayClosed(day: string, zona: string, ahora: Date): void {
  if (day >= dayInZone(ahora, `ads:${zona}`)) throw new TransientError(`La plataforma aún no ha cerrado el día ${day}.`);
}

/** Estadísticas de una campaña en un día, en la moneda de la cuenta. */
export interface CampaignDayStats {
  externalId: string;
  name: string;
  /** Si la plataforma no lo da en el informe, se conserva el que ya se conocía (o `otra` si es nueva). */
  status?: AdCampaignStatus;
  gasto: number;
  impresiones: number;
  clics: number;
  conversiones: number;
  /** `undefined` si la plataforma no lo da: no se escribe una fila a cero que parezca un dato. */
  valorConversiones?: number;
}

/** Micros a decimal sin pasar por coma flotante intermedia: `12345678` son `12.345678`. */
export function microsToDecimal(micros: string): number {
  const limpio = /^-?\d+$/.test(micros) ? micros : "0";
  const negativo = limpio.startsWith("-");
  const digitos = (negativo ? limpio.slice(1) : limpio).padStart(7, "0");
  const texto = `${digitos.slice(0, -6)}.${digitos.slice(-6)}`;
  return Number(negativo ? `-${texto}` : texto);
}

/** Número finito o 0: una cadena vacía o ilegible de la plataforma no rompe el día. */
export function toNumber(valor: unknown): number {
  const n = typeof valor === "number" ? valor : typeof valor === "string" && valor.trim() !== "" ? Number(valor) : 0;
  return Number.isFinite(n) ? n : 0;
}

/**
 * Registra las campañas vistas (alta o actualización de nombre y estado) y devuelve las filas del día.
 * Un día sin campañas devuelve una lista vacía: el motor reemplaza el día entero y no hay filas a cero inventadas.
 */
export async function recordCampaignDay(
  data: WorkspaceData,
  cuenta: AdAccountRow,
  platform: AdPlatform,
  siteId: string,
  day: string,
  estadisticas: CampaignDayStats[],
  ahora: Date,
): Promise<MetricRowInput[]> {
  const unidas = new Map<string, CampaignDayStats>();
  for (const e of estadisticas) {
    const previa = unidas.get(e.externalId);
    unidas.set(
      e.externalId,
      previa
        ? { ...e, gasto: previa.gasto + e.gasto, impresiones: previa.impresiones + e.impresiones, clics: previa.clics + e.clics, conversiones: previa.conversiones + e.conversiones, valorConversiones: previa.valorConversiones === undefined && e.valorConversiones === undefined ? undefined : (previa.valorConversiones ?? 0) + (e.valorConversiones ?? 0) }
        : e,
    );
  }
  const conocidas = new Map((await data.adCampaigns.listForAccount(cuenta.id)).map((c) => [c.externalId, c.status]));
  const filas: MetricRowInput[] = [];
  for (const e of unidas.values()) {
    await data.adCampaigns.upsertSeen(cuenta.id, { externalId: e.externalId, name: e.name, status: e.status ?? conocidas.get(e.externalId) ?? "otra" }, ahora);
    const valores: Record<(typeof CAMPAIGN_METRICS)[number], number | undefined> = { gasto: e.gasto, impresiones: e.impresiones, clics: e.clics, conversiones: e.conversiones, valor_conversiones: e.valorConversiones };
    for (const metric of CAMPAIGN_METRICS) {
      const value = valores[metric];
      if (value === undefined) continue;
      filas.push({ siteId, module: "campanas", source: platform, metric, dimensionKey: CAMPAIGN_DIMENSION_KEY, dimensionValue: e.externalId, date: day, value });
    }
  }
  return filas;
}
