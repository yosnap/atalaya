import { CAMPAIGNS_MODULE_OFF_WARNING, campaignRangeQuerySchema, campaignsQuerySchema, platformParamSchema, resolveCampaignRange } from "../../shared/campaigns-api-schema";
import type { Site } from "../db/repositories/sites";
import { campaignAccounts, campaignAlerts, campaignDetail, campaignsGa4Cross, campaignsOverview } from "../campaigns/read-model";
import { ApiError } from "../http/api-error";
import { serializeAccount, serializeGa4Cross, serializeOverview } from "./campaigns-serializers";
import { serializeEvent, serializeRule } from "./analytics-serializers";
import { parse, queryOf, requireSite } from "./route-kit";
import type { ApiRoute, RouteContext } from "./routes";

/** Rutas de lectura del módulo de campañas. Ninguna escribe ni toca una plataforma externa. */

const siteOf = (c: RouteContext): Promise<Site> => requireSite(c.params.id, (id) => c.data.sites.get(id));

function readRoute(path: string, summary: string, vacio: unknown, leer: (c: RouteContext, web: Site) => Promise<Record<string, unknown> | undefined>): ApiRoute {
  return {
    method: "GET",
    path,
    scope: "lectura",
    module: "campanas",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await c.data.modules.isActive("campanas", web.id))) return { status: 200, body: { data: vacio, moduleActive: false, warning: CAMPAIGNS_MODULE_OFF_WARNING } };
      const cuerpo = await leer(c, web);
      if (!cuerpo) throw new ApiError(404, "no_encontrado", "La campaña no existe en esta web.");
      return { status: 200, body: { data: cuerpo, moduleActive: true } };
    },
  };
}

const rangeOf = (c: RouteContext) => resolveCampaignRange(parse(campaignRangeQuerySchema, queryOf(c.url)));

export const CAMPAIGN_ROUTES: readonly ApiRoute[] = [
  readRoute("/sites/:id/campanas", "Resumen de campañas de una web: KPIs en euros, por plataforma y por campaña.", null, async (c, web) => {
    const q = parse(campaignsQuerySchema, queryOf(c.url));
    const r = await campaignsOverview(c.data, web.id, resolveCampaignRange(q), { orden: q.orden, pagina: q.pagina });
    return r.moduleActive ? serializeOverview(r) : undefined;
  }),
  // Las rutas fijas van antes que `:plataforma`: el despachador toma la primera que casa.
  readRoute("/sites/:id/campanas/cruce-ga4", "Cruce del tráfico de GA4 con las campañas por nombre o UTM; lo que no casa queda sin cruzar.", null, async (c, web) => {
    const r = await campaignsGa4Cross(c.data, web.id, rangeOf(c));
    return r.moduleActive ? serializeGa4Cross(r) : undefined;
  }),
  readRoute("/sites/:id/campanas/cuentas", "Cuentas de anuncios ligadas a la web y estado de su conexión (sin credenciales).", [], async (c, web) => ({
    accounts: (await campaignAccounts(c.data, web.id)).map(serializeAccount),
  })),
  readRoute("/sites/:id/campanas/alertas", "Reglas y eventos de alertas de campañas y de caducidad de token.", null, async (c, web) => {
    const a = await campaignAlerts(c.data, web.id);
    return { rules: a.rules.map(serializeRule), events: a.events.map(serializeEvent) };
  }),
  readRoute("/sites/:id/campanas/:plataforma", "Campañas de una plataforma (google_ads, meta_ads, tiktok_ads) en un rango.", null, async (c, web) => {
    const plataforma = parse(platformParamSchema, c.params.plataforma, "plataforma");
    const q = parse(campaignsQuerySchema, queryOf(c.url));
    const r = await campaignsOverview(c.data, web.id, resolveCampaignRange(q), { platform: plataforma, orden: q.orden, pagina: q.pagina });
    return r.moduleActive ? serializeOverview(r) : undefined;
  }),
  readRoute("/sites/:id/campanas/:plataforma/:campanaId", "Detalle de una campaña: KPIs, serie diaria y frescura.", null, async (c, web) => {
    const plataforma = parse(platformParamSchema, c.params.plataforma, "plataforma");
    const r = await campaignDetail(c.data, web.id, plataforma, c.params.campanaId ?? "", rangeOf(c));
    if (!r.moduleActive || !r.found) return undefined;
    const { campaign, ...resto } = r;
    const { name, ...id } = campaign;
    return { ...resto, campaign: { ...id, datosExternos: { name } } };
  }),
];
