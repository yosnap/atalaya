import type { Logger } from "pino";
import { z } from "zod";
import { createAdsAuth, type AdsAuth } from "../connectors/ads/account-auth";
import { createAdsRequester, safeNextUrl, type AdsCredentials, type AdsRequester } from "../connectors/ads/ads-requester";
import { GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST, META_GRAPH_API_VERSION, META_GRAPH_HOST, TIKTOK_API_VERSION, TIKTOK_HOST } from "../connectors/ads/constants";
import type { ConnectorTransport } from "../connectors/connector";
import { AuthExpiredError, NotFoundError, PermissionDeniedError, QuotaExceededError, RequestRejectedError, TransientError } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { ModuleDisabledError } from "../connectors/connector";
import { SiteNotFoundError } from "../db/errors";
import type { AdAccountRow } from "../db/repositories/ad-accounts";
import { getLogger } from "../logger";
import { BACKFILL_DAYS } from "../sources/google/resources";
import { addDays, dayInZone } from "../../shared/sync-schema";
import { REPORTING_CURRENCY, adsDayBasis, currencyCodeSchema, type AdPlatform } from "../../shared/campaigns";

export { adsDayBasis, parseAdsDayBasis } from "../../shared/campaigns";

export type AdAccountsErrorCode = "modulo_apagado" | "sin_acceso" | "limite" | "no_disponible" | "respuesta_no_valida" | "cuenta_no_valida" | "plataforma_no_configurada";

/** No se pudo descubrir o vincular una cuenta; el mensaje dice qué corregir y nunca lleva credenciales ni la respuesta. */
export class AdAccountsError extends Error {
  constructor(readonly code: AdAccountsErrorCode, mensaje: string) {
    super(mensaje);
    this.name = "AdAccountsError";
  }
}

export interface AdAccountsDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
  now?: () => Date;
  /** Parte de la aplicación de TikTok que exige su endpoint de anunciantes autorizados. */
  tiktokApp?: { appId: string; appSecret: string } | undefined;
  auth?: AdsAuth;
}

/** Una zona horaria IANA que el motor sabe usar. */
export function isValidTimeZone(zona: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

function aviso(error: unknown): AdAccountsError {
  if (error instanceof AdAccountsError) return error;
  if (error instanceof ModuleDisabledError) return new AdAccountsError("modulo_apagado", "El módulo de campañas está apagado: no se consulta ninguna plataforma.");
  if (error instanceof AuthExpiredError) return new AdAccountsError("sin_acceso", "La plataforma ha rechazado el acceso. Vuelve a conectar la cuenta.");
  if (error instanceof PermissionDeniedError) return new AdAccountsError("sin_acceso", "La plataforma no deja leer las cuentas con este acceso. Comprueba los permisos concedidos.");
  if (error instanceof QuotaExceededError) return new AdAccountsError("limite", "La plataforma ha limitado las peticiones. Inténtalo de nuevo en unos minutos.");
  if (error instanceof TransientError || error instanceof NotFoundError) return new AdAccountsError("no_disponible", "La plataforma no ha respondido bien. Inténtalo de nuevo en unos minutos.");
  if (error instanceof RequestRejectedError) return new AdAccountsError("respuesta_no_valida", "La plataforma devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
  throw error;
}

interface Descubierta {
  externalId: string;
  displayName: string | undefined;
  currencyCode: string;
  timeZone: string;
  loginCustomerId?: string;
}

const MAX_PAGINAS = 10;
const MAX_CUENTAS_GOOGLE = 50;

const googleAccesibles = z.object({ resourceNames: z.array(z.string()).default([]) });
const googleCliente = z.array(
  z.object({ results: z.array(z.object({ customer: z.object({ id: z.union([z.string(), z.number()]), currencyCode: z.string(), timeZone: z.string(), descriptiveName: z.string().optional() }) })).default([]) }),
);
const metaCuentas = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string().optional(), currency: z.string().optional(), timezone_name: z.string().optional(), account_status: z.number().optional() })).default([]),
  paging: z.object({ next: z.string().optional() }).optional(),
});
const tiktokEnvoltorio = <T extends z.ZodType>(datos: T) => z.object({ code: z.literal(0), data: z.object({ list: z.array(datos).default([]) }) });
const tiktokAutorizados = tiktokEnvoltorio(z.object({ advertiser_id: z.union([z.string(), z.number()]), advertiser_name: z.string().optional() }));
const tiktokInfo = tiktokEnvoltorio(z.object({ advertiser_id: z.union([z.string(), z.number()]), name: z.string().optional(), currency: z.string(), timezone: z.string() }));

async function descubrirGoogle(pedir: AdsRequester, scope: { workspaceId: string }, cred: Extract<AdsCredentials, { platform: "google_ads" }>, log: Logger): Promise<Descubierta[]> {
  const lista = googleAccesibles.safeParse(await pedir(scope, cred, { url: `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers` }));
  if (!lista.success) throw new AdAccountsError("respuesta_no_valida", "Google Ads devolvió una lista de cuentas inesperada.");
  const ids = lista.data.resourceNames.map((n) => /^customers\/([0-9]{10})$/.exec(n)?.[1]).filter((id): id is string => id !== undefined).slice(0, MAX_CUENTAS_GOOGLE);
  const encontradas: Descubierta[] = [];
  for (const id of ids) {
    try {
      const cuerpo = JSON.stringify({ query: "SELECT customer.id, customer.currency_code, customer.time_zone, customer.descriptive_name FROM customer" });
      const respuesta = googleCliente.safeParse(await pedir(scope, cred, { url: `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/${id}/googleAds:searchStream`, body: cuerpo }));
      const cliente = respuesta.success ? respuesta.data[0]?.results[0]?.customer : undefined;
      if (!cliente) continue;
      encontradas.push({ externalId: id, displayName: cliente.descriptiveName, currencyCode: cliente.currencyCode, timeZone: cliente.timeZone, ...(cred.loginCustomerId ? { loginCustomerId: cred.loginCustomerId } : {}) });
    } catch (error) {
      // Una cuenta sin acceso o cancelada no impide listar las demás. La autenticación y el módulo sí cortan.
      if (error instanceof AuthExpiredError || error instanceof ModuleDisabledError || error instanceof QuotaExceededError) throw error;
      log.warn({ evento: "campanas.descubrir.cuenta_omitida", plataforma: "google_ads", causa: error instanceof Error ? error.name : "desconocida" }, "Una cuenta de Google Ads no se pudo leer y se omite");
    }
  }
  return encontradas;
}

async function descubrirMeta(pedir: AdsRequester, scope: { workspaceId: string }, cred: Extract<AdsCredentials, { platform: "meta_ads" }>): Promise<Descubierta[]> {
  const base = new URL(`https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/me/adaccounts`);
  base.searchParams.set("fields", "id,name,currency,timezone_name,account_status");
  base.searchParams.set("limit", "100");
  const encontradas: Descubierta[] = [];
  let url = base.toString();
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina += 1) {
    const analizada = metaCuentas.safeParse(await pedir(scope, cred, { url }));
    if (!analizada.success) throw new AdAccountsError("respuesta_no_valida", "Meta devolvió una lista de cuentas inesperada.");
    for (const cuenta of analizada.data.data) {
      if (!/^act_[0-9]{1,20}$/.test(cuenta.id) || !cuenta.currency || !cuenta.timezone_name) continue;
      encontradas.push({ externalId: cuenta.id, displayName: cuenta.name, currencyCode: cuenta.currency, timeZone: cuenta.timezone_name });
    }
    const siguiente = analizada.data.paging?.next;
    if (!siguiente) break;
    url = safeNextUrl(url, siguiente);
  }
  return encontradas;
}

async function descubrirTikTok(pedir: AdsRequester, scope: { workspaceId: string }, cred: Extract<AdsCredentials, { platform: "tiktok_ads" }>, app: { appId: string; appSecret: string } | undefined): Promise<Descubierta[]> {
  if (!app) throw new AdAccountsError("plataforma_no_configurada", "TikTok Ads está desactivado: faltan TIKTOK_APP_ID y TIKTOK_APP_SECRET.");
  const raiz = `https://${TIKTOK_HOST}/open_api/${TIKTOK_API_VERSION}`;
  const lista = new URL(`${raiz}/oauth2/advertiser/get/`);
  lista.searchParams.set("app_id", app.appId);
  lista.searchParams.set("secret", app.appSecret);
  const autorizados = tiktokAutorizados.safeParse(await pedir(scope, cred, { url: lista.toString() }));
  if (!autorizados.success) throw new AdAccountsError("respuesta_no_valida", "TikTok devolvió una lista de anunciantes inesperada.");
  const ids = autorizados.data.data.list.map((a) => String(a.advertiser_id)).filter((id) => /^[0-9]{1,24}$/.test(id));
  if (ids.length === 0) return [];
  const info = new URL(`${raiz}/advertiser/info/`);
  info.searchParams.set("advertiser_ids", JSON.stringify(ids));
  const detalle = tiktokInfo.safeParse(await pedir(scope, cred, { url: info.toString() }));
  if (!detalle.success) throw new AdAccountsError("respuesta_no_valida", "TikTok devolvió los datos de los anunciantes en un formato inesperado.");
  return detalle.data.data.list.map((a) => ({ externalId: String(a.advertiser_id), displayName: a.name, currencyCode: a.currency, timeZone: a.timezone }));
}

/**
 * Descubre a demanda las cuentas publicitarias que ve una cuenta conectada y guarda su moneda y su zona horaria.
 * Solo lee. Una cuenta con moneda o zona no válidas se omite con un aviso: sin ellas no se puede leer el día ni convertir.
 */
export async function discoverAdAccounts(deps: AdAccountsDeps, input: { workspaceId: string; platform: AdPlatform; providerAccountId: string }): Promise<AdAccountRow[]> {
  const log = deps.logger ?? getLogger();
  const data = deps.getData(input.workspaceId);
  const cuenta = await data.providerAccounts.get(input.providerAccountId);
  const proveedor = input.platform === "google_ads" ? "google" : input.platform === "meta_ads" ? "meta" : "tiktok";
  if (!cuenta || cuenta.provider !== proveedor) throw new AdAccountsError("cuenta_no_valida", "La cuenta conectada no existe en este espacio.");
  const auth = deps.auth ?? createAdsAuth({ db: deps.db, getData: deps.getData, transport: deps.transport, logger: log });
  const pedir = createAdsRequester({ transport: deps.transport, db: deps.db });
  const scope = { workspaceId: input.workspaceId };
  try {
    const cred = await auth.resolve(input.workspaceId, input.platform, input.providerAccountId);
    let vistas: Descubierta[];
    try {
      vistas = cred.platform === "google_ads" ? await descubrirGoogle(pedir, scope, cred, log) : cred.platform === "meta_ads" ? await descubrirMeta(pedir, scope, cred) : await descubrirTikTok(pedir, scope, cred, deps.tiktokApp);
    } catch (error) {
      await auth.handleFailure(input.workspaceId, input.platform, input.providerAccountId, error);
      throw error;
    }
    const guardadas: AdAccountRow[] = [];
    for (const vista of vistas) {
      if (!currencyCodeSchema.safeParse(vista.currencyCode).success || !isValidTimeZone(vista.timeZone)) {
        log.warn({ evento: "campanas.descubrir.cuenta_omitida", plataforma: input.platform, causa: "moneda_o_zona_no_valida" }, "Una cuenta se omite porque su moneda o su zona horaria no son válidas");
        continue;
      }
      guardadas.push(
        await data.adAccounts.upsertDiscovered({
          providerAccountId: input.providerAccountId,
          platform: input.platform,
          externalId: vista.externalId,
          ...(vista.loginCustomerId ? { loginCustomerId: vista.loginCustomerId } : {}),
          ...(vista.displayName ? { displayName: vista.displayName } : {}),
          currencyCode: vista.currencyCode,
          timeZone: vista.timeZone,
        }),
      );
    }
    log.info({ evento: "campanas.descubrir", workspaceId: input.workspaceId, plataforma: input.platform, cuentas: guardadas.length }, "Cuentas publicitarias descubiertas");
    return guardadas;
  } catch (error) {
    throw aviso(error);
  }
}

/** Hoy en la zona de la cuenta (Europe/Madrid si no tiene), para que el relleno no cuente un día de más o de menos. */
const hoyEnZona = (ahora: Date, zona: string | null | undefined, moneda: string) => dayInZone(ahora, adsDayBasis(zona || "Europe/Madrid", moneda));

/**
 * Vincula una cuenta publicitaria descubierta a una web: una cuenta por plataforma y web. Crea la conexión de la
 * fuente con la zona y la moneda de la cuenta como base de día y pide el relleno de 30 días. Una cuenta de otro
 * espacio no existe aquí: el repositorio filtra siempre por espacio de trabajo.
 */
export async function linkAdAccount(deps: AdAccountsDeps, input: { workspaceId: string; siteId: string; adAccountId: string }): Promise<{ adAccount: AdAccountRow; connectionId: string; backfillRequested: true }> {
  const data = deps.getData(input.workspaceId);
  if (!(await data.sites.get(input.siteId))) throw new SiteNotFoundError();
  const cuenta = await data.adAccounts.get(input.adAccountId);
  if (!cuenta || cuenta.status !== "activa") throw new AdAccountsError("cuenta_no_valida", "La cuenta publicitaria no está disponible. Vuelve a buscar las cuentas de la plataforma.");
  const ligada = await data.adAccounts.linkToSite(cuenta.id, input.siteId);
  const conexion = await data.connections.link({
    siteId: input.siteId,
    source: cuenta.platform,
    providerAccountId: cuenta.providerAccountId,
    resourceId: cuenta.externalId,
    resourceLabel: cuenta.displayName ?? cuenta.externalId,
    resourceMeta: { currencyCode: cuenta.currencyCode, timeZone: cuenta.timeZone, reportingCurrency: REPORTING_CURRENCY },
    dayBasis: adsDayBasis(cuenta.timeZone, cuenta.currencyCode),
  });
  await data.alerts.rules.ensureTokenRule(input.siteId, cuenta.platform);
  const ahora = (deps.now ?? (() => new Date()))();
  // Cada paso anterior es idempotente; este también: volver a vincular no apila rellenos pendientes.
  const pendientes = await data.syncRequests.listPending();
  const hoy = hoyEnZona(ahora, cuenta.timeZone, cuenta.currencyCode);
  if (!pendientes.some((p) => p.siteId === input.siteId && p.source === cuenta.platform && p.kind === "relleno")) {
    await data.syncRequests.create({ siteId: input.siteId, source: cuenta.platform, kind: "relleno", range: { rangeFrom: addDays(hoy, -BACKFILL_DAYS), rangeTo: addDays(hoy, -1) } });
  }
  (deps.logger ?? getLogger()).info({ evento: "campanas.cuenta.vinculada", workspaceId: input.workspaceId, siteId: input.siteId, plataforma: cuenta.platform, conexionId: conexion.id }, "Cuenta publicitaria vinculada a la web");
  return { adAccount: ligada, connectionId: conexion.id, backfillRequested: true };
}
