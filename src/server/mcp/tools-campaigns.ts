import { z } from "zod";
import { adPlatformSchema } from "../../shared/campaigns";
import { CAMPAIGNS_MODULE_OFF_WARNING, CAMPAIGN_ORDERS, resolveCampaignRange, withCampaignRange } from "../../shared/campaigns-api-schema";
import { serializeAccount, serializeAlertsView, serializeGa4Cross, serializeOverview } from "../api/campaigns-serializers";
import { campaignAccounts, campaignAlerts, campaignDetail, campaignsGa4Cross, campaignsOverview } from "../campaigns/read-model";
import { SiteNotFoundError } from "../db";
import { WriteDefinitivelyFailedError, previsualizarCambio } from "../writes/service";
import { registroDeEscrituras } from "../writes/runtime";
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
    name: "campanas_previsualizar_cambio",
    title: "Previsualizar un cambio de campaña",
    description:
      "Deja preparado un cambio de campaña (pausar, reactivar o presupuesto) con el antes y el después exactos. No escribe en la plataforma: el cambio queda pendiente y lo tiene que revisar y aplicar un gestor desde la web.",
    scope: "escritura:campanas",
    module: "campanas",
    input: z.strictObject({
      siteId,
      plataforma: z.enum(["google_ads", "meta_ads"]).describe("Plataforma de la campaña"),
      campanaId: z.string().min(1).max(64).describe("Identificador de la campaña en la plataforma"),
      accion: z.enum(["pausar", "reactivar", "presupuesto"]),
      presupuestoDiario: z.number().positive().optional().describe("Importe diario; obligatorio al cambiar el presupuesto"),
    }),
    run: async (a, c) => {
      if (a.accion === "presupuesto" && a.presupuestoDiario === undefined) throw new ToolFailure("Indica `presupuestoDiario` para cambiar el presupuesto.");
      const acciones = registroDeEscrituras({ db: c.db, getData: () => c.data, transport: c.transport });
      try {
        const pendiente = await previsualizarCambio(
          { data: c.data, acciones },
          {
            siteId: a.siteId,
            plataforma: a.plataforma === "google_ads" ? "google_ads" : "meta",
            accion: a.accion,
            target: a.campanaId,
            cambio: a.presupuestoDiario === undefined ? {} : { presupuestoDiario: a.presupuestoDiario },
            actor: { kind: "clave", id: c.grant.keyId },
          },
        );
        return {
          data: {
            previewId: pendiente.id,
            caduca: pendiente.expiresAt.toISOString(),
            antes: pendiente.payload.antes,
            despues: pendiente.payload.despues,
            comoAplicar: "Un gestor del espacio tiene que revisarlo y aplicarlo desde la web.",
          },
        };
      } catch (error) {
        if (error instanceof WriteDefinitivelyFailedError) throw new ToolFailure(`No se puede previsualizar ese cambio (${error.code}).`);
        if (error instanceof SiteNotFoundError) throw new ToolFailure("La web no existe en este espacio.");
        throw new ToolFailure("No se ha podido previsualizar el cambio: revisa la conexión y la cuenta de la plataforma.");
      }
    },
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
