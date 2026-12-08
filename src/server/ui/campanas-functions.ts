import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SeccionUi } from "../../shared/alertas-ui";
import type { AlertValues } from "../../shared/alert-schema";
import { adPlatformSchema } from "../../shared/campaigns";
import { CAMPAIGN_ORDERS, resolveCampaignRange } from "../../shared/campaigns-api-schema";
import { DIAS_RANGO, RANGOS_CAMPANAS } from "../../shared/campanas-ui";
import { esGestorDeEspacio } from "../../shared/roles";
import { serializeAccount, serializeAlertsView, serializeGa4Cross, serializeOverview } from "../api/campaigns-serializers";
import { campaignAccounts, campaignAlerts, campaignDetail, campaignsGa4Cross, campaignsOverview } from "../campaigns/read-model";
import { cambiarEstadoReglaDeCampanas, crearReglaDeCampanas } from "../campaigns/umbrales";
import { SiteNotFoundError, type WorkspaceData } from "../db";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { CampanasModuloApagadoError, CampanasPermissionError } from "./ui-errors";

const MS_DIA = 86_400_000;

/** Rango de la URL («30-dias») a fechas: termina ayer en hora de Madrid, como el valor por defecto de la API. */
export function rangoDeUrl(rango: (typeof RANGOS_CAMPANAS)[number] | undefined) {
  const base = resolveCampaignRange({});
  const dias = DIAS_RANGO[rango ?? "30-dias"];
  const fin = new Date(`${base.to}T00:00:00Z`);
  return { from: new Date(fin.getTime() - (dias - 1) * MS_DIA).toISOString().slice(0, 10), to: base.to };
}

async function seccion(siteId: string): Promise<{ data: WorkspaceData; comun: SeccionUi }> {
  const sesion = await requireSesionConAlcance();
  const web = await exigirWeb(sesion, siteId);
  if (!web) throw new SiteNotFoundError();
  return {
    data: sesion.data,
    comun: { web: { id: web.id, name: web.name, domain: web.domain }, moduloActivo: await sesion.data.modules.isActive("campanas", web.id), puedeGestionar: esGestorDeEspacio(sesion.role) },
  };
}

const rango = z.enum(RANGOS_CAMPANAS).optional();
const entradaResumen = z.object({ siteId: z.uuid(), rango, plataforma: adPlatformSchema.optional(), orden: z.enum(CAMPAIGN_ORDERS).optional(), pagina: z.number().int().min(1).max(10_000).optional() });

/** Resumen de campañas: con el módulo apagado no se lee nada y la pantalla avisa. */
export const getCampanasResumen = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("campanas.resumen", {}, async () => {
      const e = entradaResumen.parse(bruto);
      const { data, comun } = await seccion(e.siteId);
      if (!comun.moduloActivo) return { ...comun, resumen: null };
      const r = await campaignsOverview(data, comun.web.id, rangoDeUrl(e.rango), { platform: e.plataforma, orden: e.orden ?? "gasto", pagina: e.pagina ?? 1 });
      return { ...comun, resumen: r.moduleActive ? serializeOverview(r) : null };
    }),
  );

const entradaDetalle = z.object({ siteId: z.uuid(), rango, plataforma: adPlatformSchema, campanaId: z.string().min(1).max(64) });

export const getCampanaDetalle = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("campanas.detalle", {}, async () => {
      const e = entradaDetalle.parse(bruto);
      const { data, comun } = await seccion(e.siteId);
      if (!comun.moduloActivo) return { ...comun, detalle: null, existe: true };
      const r = await campaignDetail(data, comun.web.id, e.plataforma, e.campanaId, rangoDeUrl(e.rango));
      if (!r.moduleActive || !r.found) return { ...comun, detalle: null, existe: false };
      const { campaign, ...resto } = r;
      const { name, ...ident } = campaign;
      return { ...comun, existe: true, detalle: { ...resto, campaign: { ...ident, datosExternos: { name } } } };
    }),
  );

export const getCampanasCruce = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("campanas.cruce", {}, async () => {
      const e = z.object({ siteId: z.uuid(), rango }).parse(bruto);
      const { data, comun } = await seccion(e.siteId);
      if (!comun.moduloActivo) return { ...comun, cruce: null };
      const r = await campaignsGa4Cross(data, comun.web.id, rangoDeUrl(e.rango));
      return { ...comun, cruce: r.moduleActive ? serializeGa4Cross(r) : null };
    }),
  );

/** Cuentas ligadas a la web, reglas y eventos de alertas de plataformas y campañas para crear umbrales. */
export const getCampanasCuentas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("campanas.cuentas", {}, async () => {
      const { siteId } = z.object({ siteId: z.uuid() }).parse(bruto);
      const { data, comun } = await seccion(siteId);
      if (!comun.moduloActivo) return { ...comun, cuentas: [], campanas: [], alertas: { rules: [], events: [] } };
      const cuentas = (await campaignAccounts(data, comun.web.id)).map(serializeAccount);
      const campanas = [];
      for (const c of cuentas) for (const k of await data.adCampaigns.listForAccount(c.id)) campanas.push({ id: k.id, platform: c.platform, currency: c.currency, datosExternos: { name: k.name } });
      const alertas = serializeAlertsView(await campaignAlerts(data, comun.web.id));
      return { ...comun, cuentas, campanas, alertas: { rules: alertas.rules, events: alertas.events.map((e) => ({ ...e, values: e.values as AlertValues })) } };
    }),
  );

async function escritura(siteId: string) {
  const s = await seccion(siteId);
  if (!s.comun.puedeGestionar) throw new CampanasPermissionError();
  if (!s.comun.moduloActivo) throw new CampanasModuloApagadoError();
  return s.data;
}

/** Crea un umbral de alerta (de plataforma o de una campaña) con el mismo esquema que la API. */
export const crearUmbralCampana = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi("campanas.umbral.crear", {}, async () => {
      const d = await escritura(z.object({ siteId: z.uuid() }).parse(data).siteId);
      return crearReglaDeCampanas(d, data);
    }),
  );

/** Pausa, reactiva o archiva una regla de campañas. Una incorporada solo se pausa o se reactiva. */
export const cambiarEstadoUmbralCampana = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi("campanas.umbral.estado", {}, async () => {
      const e = z.object({ siteId: z.uuid(), id: z.uuid(), estado: z.enum(["activa", "pausada", "archivada"]) }).parse(data);
      const d = await escritura(e.siteId);
      return cambiarEstadoReglaDeCampanas(d, e.siteId, e.id, e.estado);
    }),
  );
