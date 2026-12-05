import { CAMPAIGNS_MODULE_OFF_WARNING, campaignRangeQuerySchema, campaignsQuerySchema, platformParamSchema, resolveCampaignRange } from "../../shared/campaigns-api-schema";
import type { Site } from "../db/repositories/sites";
import { campaignAccounts, campaignAlerts, campaignDetail, campaignsGa4Cross, campaignsOverview } from "../campaigns/read-model";
import { ApiError } from "../http/api-error";
import { serializeAccount, serializeAlertsView, serializeGa4Cross, serializeOverview } from "./campaigns-serializers";
import { readJsonBody } from "./route-kit";
import { parse, queryOf, requireSite } from "./route-kit";
import type { ApiRoute, RouteContext } from "./routes";
import { z } from "zod";
import { aValores } from "../../shared/escrituras-ui";
import { NotFoundError } from "../connectors/source-reader";
import { WriteDefinitivelyFailedError, previsualizarCambio } from "../writes/service";
import { registroDeEscrituras } from "../writes/runtime";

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
    return serializeAlertsView(await campaignAlerts(c.data, web.id));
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

/** Cuerpo del preview: la acción y, si es presupuesto, el importe. Nada más. */
const previewBodySchema = z
  .object({
    accion: z.enum(["pausar", "reactivar", "presupuesto"]),
    presupuestoDiario: z.number().positive().optional(),
  })
  .strict();

/**
 * Previsualiza un cambio de campaña desde la API. **No escribe en la plataforma**: deja el cambio pendiente y lo
 * atribuye a la clave, para que un gestor lo revise en la web y lo aplique. Una clave nunca aplica.
 */
function previewRoute(path: string, summary: string): ApiRoute {
  return {
    method: "POST",
    path,
    scope: "escritura:campanas",
    module: "campanas",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await c.data.modules.isActive("campanas", web.id))) throw new ApiError(409, "modulo_apagado", CAMPAIGNS_MODULE_OFF_WARNING);
      const plataforma = parse(platformParamSchema, c.params.plataforma ?? "");
      if (plataforma !== "google_ads" && plataforma !== "meta_ads") throw new ApiError(409, "sin_escritura", "Esta plataforma todavía no admite escritura.");
      const q = parse(previewBodySchema, await readJsonBody(c));
      if (q.accion === "presupuesto" && q.presupuestoDiario === undefined) throw new ApiError(422, "falta_presupuesto", "Indica `presupuestoDiario` para cambiar el presupuesto.");
      const acciones = registroDeEscrituras({ db: c.crmdev.db, getData: c.crmdev.getData, transport: c.crmdev.transport });
      try {
        const pendiente = await previsualizarCambio(
          { data: c.data, acciones },
          {
            siteId: web.id,
            plataforma: plataforma === "google_ads" ? "google_ads" : "meta",
            accion: q.accion,
            target: c.params.campanaId ?? "",
            cambio: q.presupuestoDiario === undefined ? {} : { presupuestoDiario: q.presupuestoDiario },
            actor: { kind: "clave", id: c.grant.keyId },
          },
        );
        return {
          status: 201,
          body: {
            data: {
              previewId: pendiente.id,
              caduca: pendiente.expiresAt.toISOString(),
              antes: aValores(pendiente.payload.antes as Record<string, unknown>),
              despues: aValores(pendiente.payload.despues as Record<string, unknown>),
              comoAplicar: "Un gestor del espacio tiene que revisarlo y aplicarlo desde la web: una clave nunca aplica.",
            },
          },
        };
      } catch (error) {
        if (error instanceof WriteDefinitivelyFailedError) throw new ApiError(422, error.code, "No se puede previsualizar ese cambio en esta campaña.");
        if (error instanceof NotFoundError) throw new ApiError(404, "no_encontrado", "La conexión de la plataforma o la cuenta de esta web no está disponible.");
        throw error;
      }
    },
  };
}

export const CAMPAIGN_WRITE_ROUTES: readonly ApiRoute[] = [
  previewRoute("/sites/:id/campanas/:plataforma/:campanaId/preview", "Previsualiza un cambio de campaña (pausar, reactivar o presupuesto). No escribe en la plataforma: deja el cambio pendiente de que un gestor lo aplique en la web."),
];
