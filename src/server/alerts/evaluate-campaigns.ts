import type { AlertRule } from "../db/repositories/alerts";
import type { WorkspaceData } from "../db";
import { TOKEN_EXPIRY_WARNING_DAYS, type RuleOutcome } from "../../shared/alert-schema";
import { toMicros } from "../campaigns/decimal";
import { adsDayBasis, type AdPlatform } from "../../shared/campaigns";
import { addDays, dayInZone } from "../../shared/sync-schema";

/**
 * Evaluación de las reglas de alerta de campañas. Solo lee la base de datos. Los resultados llevan números y
 * códigos: el nombre de la campaña es texto externo y nunca entra en un evento.
 */

const redondear = (n: number) => Math.round(n * 1e6) / 1e6;
const DIA_MS = 86_400_000;

/** Cuenta de anuncios ligada a la web en la plataforma de la regla. */
async function accountOf(data: WorkspaceData, regla: AlertRule) {
  const cuentas = await data.adAccounts.list(regla.source as AdPlatform);
  return cuentas.find((c) => c.siteId === regla.siteId && c.status === "activa");
}

/**
 * Regla de umbral de una campaña sobre `gasto` o `cpa`, en la moneda de la cuenta. Se evalúa el último día
 * completo en la zona de la cuenta (nunca el día en curso). Con gasto y sin conversiones, el CPA no se puede
 * calcular: la regla de «mayor que» se dispara si el gasto del día supera el CPA máximo (decisión de producto).
 */
export async function evaluateCampaignThreshold(data: WorkspaceData, regla: AlertRule, now: Date): Promise<RuleOutcome> {
  const cuenta = await accountOf(data, regla);
  if (!cuenta) return { status: "sin_conexion", reason: "sin_cuenta" };
  const campana = regla.campaignId ? await data.adCampaigns.get(regla.campaignId) : undefined;
  if (!campana || campana.adAccountId !== cuenta.id) return { status: "sin_datos", reason: "campana_ajena" };

  const dia = addDays(dayInZone(now, adsDayBasis(cuenta.timeZone, cuenta.currencyCode)), -1);
  const lectura = await data.metrics.query({ siteId: regla.siteId, module: "campanas", source: regla.source!, from: dia, to: dia });
  if (!lectura.moduleActive) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const valor = (metrica: string) => {
    const fila = lectura.rows.find((f) => f.metric === metrica && f.dimensionKey === "campaign" && f.dimensionValue === campana.externalId && f.date === dia);
    return fila?.value;
  };
  const gasto = valor("gasto");
  if (gasto === undefined) return { status: "sin_datos", reason: "dia_sin_datos" };

  const mayor = regla.operator === "mayor";
  const umbral = regla.threshold!;
  const compara = (v: number) => (mayor ? v > umbral : v < umbral);
  const code = mayor ? "umbral_superado" : "umbral_no_alcanzado";

  if (regla.metric === "gasto") {
    return { status: compara(gasto) ? "cumple" : "no_cumple", period: dia, code, values: { valor: redondear(gasto), umbral } };
  }
  const conversiones = valor("conversiones") ?? 0;
  if (conversiones > 0) {
    // CPA en micros enteros (BigInt) para no arrastrar error de coma flotante.
    const cpa = Number((toMicros(gasto) * 1_000_000n) / toMicros(conversiones)) / 1e6;
    return { status: compara(cpa) ? "cumple" : "no_cumple", period: dia, code, values: { valor: redondear(cpa), umbral, conversiones } };
  }
  // Sin conversiones el CPA es indefinido: sin gasto no hay nada que juzgar; con gasto, el gasto ya es peor que cualquier CPA.
  if (gasto <= 0) return { status: "sin_datos", reason: "sin_gasto" };
  const cumple = mayor && gasto > umbral;
  return { status: cumple ? "cumple" : "no_cumple", period: dia, code, values: { valor: redondear(gasto), umbral, conversiones: 0, sinConversiones: 1 } };
}

/** Regla incorporada: el token de la cuenta caduca en `TOKEN_EXPIRY_WARNING_DAYS` días o menos (o ya caducó). */
export async function evaluateTokenExpiry(data: WorkspaceData, regla: AlertRule, now: Date): Promise<RuleOutcome> {
  if (!(await data.modules.isActive("campanas", regla.siteId))) return { status: "modulo_apagado", reason: "modulo_apagado" };
  const cuenta = await accountOf(data, regla);
  if (!cuenta) return { status: "sin_conexion", reason: "sin_cuenta" };
  const proveedor = await data.providerAccounts.get(cuenta.providerAccountId);
  if (!proveedor) return { status: "sin_conexion", reason: "sin_cuenta" };
  if (!proveedor.tokenExpiresAt) return { status: "sin_datos", reason: "sin_caducidad" };
  const restantes = Math.floor((proveedor.tokenExpiresAt.getTime() - now.getTime()) / DIA_MS);
  const cumple = restantes <= TOKEN_EXPIRY_WARNING_DAYS;
  // El periodo es el día de caducidad: renovar el token da otro periodo y un aviso nuevo si vuelve a acercarse.
  return { status: cumple ? "cumple" : "no_cumple", period: proveedor.tokenExpiresAt.toISOString().slice(0, 10), code: "token_por_caducar", values: { diasRestantes: Math.max(restantes, 0) } };
}
