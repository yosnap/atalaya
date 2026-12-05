/**
 * Consultas GAQL de solo lectura. Las consultas del servidor se construyen aquí con fechas validadas;
 * antes de salir, cualquier consulta pasa por `assertReadOnlyGaql`.
 */

/** Recursos desde los que se permite leer. */
const ALLOWED_RESOURCES = new Set(["campaign", "customer", "campaign_budget"]);

export class UnsafeGaqlError extends Error {
  constructor(motivo: string) {
    super(`Consulta GAQL rechazada: ${motivo}.`);
    this.name = "UnsafeGaqlError";
  }
}

/** Acepta solo un `SELECT ... FROM recurso` simple, sin `;` ni verbos de escritura, de un recurso de la lista. */
export function assertReadOnlyGaql(consulta: string): void {
  const texto = consulta.trim();
  if (!/^select\s/i.test(texto)) throw new UnsafeGaqlError("debe empezar por SELECT");
  if (texto.includes(";")) throw new UnsafeGaqlError("no admite varias sentencias");
  if (/\b(mutate|create|update|remove|delete|insert|set)\b/i.test(texto)) throw new UnsafeGaqlError("contiene un verbo de escritura");
  const desde = /\bfrom\s+([a-z_]+)/i.exec(texto);
  if (!desde || !ALLOWED_RESOURCES.has(desde[1]!.toLowerCase())) throw new UnsafeGaqlError("recurso fuera de la lista");
}

function assertDay(valor: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || Number.isNaN(Date.parse(`${valor}T00:00:00Z`))) throw new UnsafeGaqlError("fecha no válida");
  return valor;
}

/** Informe diario por campaña entre dos días (en la zona horaria de la cuenta). */
export function campaignReportQuery(desde: string, hasta: string): string {
  return [
    "SELECT campaign.id, campaign.name, campaign.status, segments.date,",
    "metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value",
    "FROM campaign",
    `WHERE segments.date BETWEEN '${assertDay(desde)}' AND '${assertDay(hasta)}'`,
  ].join(" ");
}

/** Id numérico de campaña: solo dígitos, sin comillas ni operadores. */
function assertCampaignId(id: string): string {
  if (!/^[0-9]{1,20}$/.test(id)) throw new UnsafeGaqlError("id de campaña no válido");
  return id;
}

/** Estado y presupuesto asociado de una campaña, para previsualizar un cambio. */
export function campaignForWriteQuery(campaignId: string): string {
  return `SELECT campaign.id, campaign.name, campaign.status, campaign.campaign_budget FROM campaign WHERE campaign.id = ${assertCampaignId(campaignId)}`;
}

/** Presupuesto de la campaña y si es compartido con otras: si lo es, no se cambia desde aquí. */
export function campaignBudgetQuery(campaignId: string): string {
  return `SELECT campaign_budget.id, campaign_budget.amount_micros, campaign_budget.explicitly_shared FROM campaign_budget WHERE campaign.id = ${assertCampaignId(campaignId)}`;
}

/** Moneda y zona horaria de la cuenta. */
export const CUSTOMER_INFO_QUERY = "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1";
