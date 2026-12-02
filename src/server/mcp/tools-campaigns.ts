import { z } from "zod";
import { adPlatformSchema } from "../../shared/campaigns";
import { CAMPAIGNS_MODULE_OFF_WARNING, CAMPAIGN_ORDERS, resolveCampaignRange, withCampaignRange } from "../../shared/campaigns-api-schema";
import { serializeAccount, serializeAlertsView, serializeGa4Cross, serializeOverview } from "../api/campaigns-serializers";
import { campaignAccounts, campaignAlerts, campaignDetail, campaignsGa4Cross, campaignsOverview } from "../campaigns/read-model";
import { defineTool, ToolFailure, type McpTool, type ToolContext } from "./tool-kit";

/**
 * Herramientas MCP del módulo de campañas. Solo leen (alcance `lectura`): ninguna conecta cuentas, cambia reglas ni
 * toca una plataforma. Un módulo apagado en el espacio las oculta; apagado solo en una web, responden vacío con aviso.
 * El texto de campañas y cuentas sale bajo `datosExternos`, igual que en la API REST.
 */

const siteId = z.uuid().describe("Identificador de la web");

async function leer(contexto: ToolContext, id: string, lectura: (siteId: string) => Promise<Record<string, unknown> | undefined>) {
  const web = await contexto.data.sites.get(id);
  if (!web) throw new ToolFailure("La web no existe en este espacio.");
  if (!(await contexto.data.modules.isActive("campanas", web.id))) return { data: null, moduleActive: false, warning: CAMPAIGNS_MODULE_OFF_WARNING };
  const datos = await lectura(web.id);
  if (!datos) throw new ToolFailure("La campaña no existe en esta web.");
  return { data: datos, moduleActive: true };
}

const rango = { from: z.iso.date().optional().describe("Primer día AAAA-MM-DD (por defecto, 30 días hasta ayer)"), to: z.iso.date().optional().describe("Último día AAAA-MM-DD") };

export const CAMPAIGN_TOOLS: readonly McpTool[] = [
  defineTool({
    name: "campanas_resumen",
    title: "Resumen de campañas",
    description: "KPIs de campañas de una web en euros (con el tipo del BCE de cada día), por plataforma y por campaña. Lo que no tiene tipo de cambio sale como sin convertir y no se suma.",
    scope: "lectura",
    module: "campanas",
    input: withCampaignRange({ siteId, platform: adPlatformSchema.optional(), orden: z.enum(CAMPAIGN_ORDERS).default("gasto"), pagina: z.number().int().min(1).max(10_000).default(1), ...rango }),
    run: (a, c) =>
      leer(c, a.siteId, async (id) => {
        const r = await campaignsOverview(c.data, id, resolveCampaignRange(a), { platform: a.platform, orden: a.orden, pagina: a.pagina });
        return r.moduleActive ? serializeOverview(r) : undefined;
      }),
  }),
  defineTool({
    name: "campanas_campana",
    title: "Detalle de una campaña",
    description: "KPIs, serie diaria y frescura de una campaña de una plataforma de anuncios. El nombre sale bajo datosExternos.",
    scope: "lectura",
    module: "campanas",
    input: withCampaignRange({ siteId, platform: adPlatformSchema, campaignId: z.string().min(1).max(64).describe("Identificador externo de la campaña"), ...rango }),
    run: (a, c) =>
      leer(c, a.siteId, async (id) => {
        const r = await campaignDetail(c.data, id, a.platform, a.campaignId, resolveCampaignRange(a));
        if (!r.moduleActive || !r.found) return undefined;
        const { campaign, ...resto } = r;
        const { name, ...ident } = campaign;
        return { ...resto, campaign: { ...ident, datosExternos: { name } } };
      }),
  }),
  defineTool({
    name: "campanas_cruce_ga4",
    title: "Cruce de campañas con GA4",
    description: "Sesiones, conversiones e ingresos de GA4 casados con las campañas por nombre o UTM. Lo que no casa queda sin cruzar y nunca se reparte. Cada fuente atribuye con su propio modelo.",
    scope: "lectura",
    module: "campanas",
    input: withCampaignRange({ siteId, ...rango }),
    run: (a, c) =>
      leer(c, a.siteId, async (id) => {
        const r = await campaignsGa4Cross(c.data, id, resolveCampaignRange(a));
        return r.moduleActive ? serializeGa4Cross(r) : undefined;
      }),
  }),
  defineTool({
    name: "campanas_alertas",
    title: "Alertas de campañas",
    description: "Reglas y eventos de alertas por umbral de campaña y de caducidad de token, y las cuentas de anuncios con el estado de su conexión (sin credenciales).",
    scope: "lectura",
    module: "campanas",
    input: z.strictObject({ siteId }),
    run: (a, c) =>
      leer(c, a.siteId, async (id) => ({
        ...serializeAlertsView(await campaignAlerts(c.data, id)),
        accounts: (await campaignAccounts(c.data, id)).map(serializeAccount),
      })),
  }),
];
