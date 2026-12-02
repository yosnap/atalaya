import type { Logger } from "pino";
import { z } from "zod";
import type { ConnectionSource } from "../../../shared/connection-sources";
import { createGuardedRequester, type ConnectorScope, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { errorFromGoogleResponse } from "./errors";
import { ConnectionNotFoundError, ProviderAccountNotFoundError, SiteNotFoundError } from "../../db/errors";
import type { Database, WorkspaceData } from "../../db";
import { getLogger } from "../../logger";
import { GOOGLE_ANALYTICS_SCOPE, GOOGLE_SEARCH_CONSOLE_SCOPE, GOOGLE_TAGMANAGER_SCOPE } from "../../oauth/google-config";
import type { GoogleTokenManager } from "../../oauth/google-tokens";
import type { ConnectionSummary } from "../../db/repositories/connections";

/** Fuentes de Google que se enlazan a una web. */
export type GoogleSource = Extract<ConnectionSource, "ga4" | "gtm" | "search_console">;

const SCOPE_DE: Record<GoogleSource, string> = {
  ga4: GOOGLE_ANALYTICS_SCOPE,
  gtm: GOOGLE_TAGMANAGER_SCOPE,
  search_console: GOOGLE_SEARCH_CONSOLE_SCOPE,
};

/** Días que pide el relleno inicial al enlazar (hasta ayer, en UTC). */
export const BACKFILL_DAYS = 30;
const MAX_PAGINAS = 10;

export type GoogleResourceErrorCode = "scope_insuficiente" | "recurso_no_disponible" | "zona_no_valida" | "respuesta_no_valida";

/** Un recurso no se puede listar o enlazar; el mensaje dice qué corregir y no lleva nada de la respuesta de Google. */
export class GoogleResourceError extends Error {
  constructor(readonly code: GoogleResourceErrorCode, mensaje: string) {
    super(mensaje);
    this.name = "GoogleResourceError";
  }
}

export interface GoogleResourceDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  tokens: Pick<GoogleTokenManager, "getAuthorization">;
  logger?: Logger;
  now?: () => Date;
}

export interface Ga4Property {
  propertyId: string;
  name: string;
  accountName: string;
}
export interface GtmContainer {
  resourceId: string;
  accountId: string;
  containerId: string;
  name: string;
  publicId: string;
  domains: string[];
}
export interface SearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

/** Texto que viene de Google: se trata como dato (sin control, acotado) y nunca se interpreta. */
const texto = (max: number) =>
  z
    .string()
    .transform((t) => [...t].filter((c) => c >= " " && c !== "\u007f").join("").trim().slice(0, max));

const accountSummaries = z.object({
  accountSummaries: z
    .array(
      z.object({
        displayName: texto(200).default(""),
        propertySummaries: z.array(z.object({ property: z.string().regex(/^properties\/\d{1,20}$/), displayName: texto(200).default("") })).default([]),
      }),
    )
    .default([]),
  nextPageToken: z.string().max(2000).optional(),
});
const propertyDetail = z.object({ displayName: texto(200).default(""), timeZone: z.string().max(80), currencyCode: z.string().max(10).default("") });
const MEASUREMENT_ID = /^G-[A-Z0-9]{4,20}$/;
const dataStreams = z.object({
  dataStreams: z.array(z.object({ webStreamData: z.object({ measurementId: z.string().max(40) }).optional() })).default([]),
  nextPageToken: z.string().max(2000).optional(),
});
const gtmAccounts = z.object({ account: z.array(z.object({ accountId: z.string().regex(/^\d{1,20}$/) })).default([]), nextPageToken: z.string().max(2000).optional() });
const gtmContainer = z.object({
  accountId: z.string().regex(/^\d{1,20}$/),
  containerId: z.string().regex(/^\d{1,20}$/),
  name: texto(200).default(""),
  publicId: texto(40).default(""),
  domainName: z.array(texto(200)).max(50).default([]),
  usageContext: z.array(texto(40)).max(10).default([]),
});
const gtmContainers = z.object({ container: z.array(gtmContainer).default([]), nextPageToken: z.string().max(2000).optional() });
const gscSites = z.object({ siteEntry: z.array(z.object({ siteUrl: z.string().min(1).max(300), permissionLevel: z.string().max(40) })).default([]) });

const TIMEZONE = /^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/;
const RECURSO_VALIDO: Record<GoogleSource, RegExp> = {
  ga4: /^\d{1,20}$/,
  gtm: /^accounts\/\d{1,20}\/containers\/\d{1,20}$/,
  search_console: /^(sc-domain:[a-z0-9.-]{1,250}|https?:\/\/\S{1,280})$/i,
};

async function cuentaDeGoogle(deps: GoogleResourceDeps, workspaceId: string, accountId: string, source: GoogleSource) {
  const cuenta = await deps.getData(workspaceId).providerAccounts.get(accountId);
  // Una cuenta de otro espacio no aparece: el repositorio filtra por espacio.
  if (!cuenta || cuenta.provider !== "google" || cuenta.status !== "activa" || !cuenta.enabled) throw new ProviderAccountNotFoundError();
  if (!cuenta.scopesGranted.includes(SCOPE_DE[source])) {
    throw new GoogleResourceError("scope_insuficiente", "Esta cuenta de Google no dio permiso para esta fuente. Vuelve a conectarla y acepta todos los permisos de lectura.");
  }
  return cuenta;
}

/** Hace la petición por el requester con el módulo comprobado en espacio y web antes de salir. */
async function pedir<T>(deps: GoogleResourceDeps, scope: ConnectorScope, accountId: string, url: string, esquema: z.ZodType<T>): Promise<T> {
  const requester = createGuardedRequester({
    db: deps.db,
    module: "analiticas",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: (s) => deps.tokens.getAuthorization(s.workspaceId, accountId),
  });
  const respuesta = await requester(scope, { url });
  const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
  if (fallo) throw fallo;
  let json: unknown;
  try {
    json = JSON.parse(respuesta.body);
  } catch {
    json = undefined;
  }
  const valido = esquema.safeParse(json);
  if (!valido.success) {
    (deps.logger ?? getLogger()).warn({ evento: "google.recursos.respuesta_no_valida", url: new URL(url).pathname, workspaceId: scope.workspaceId }, "Google devolvió una respuesta que no se puede leer");
    throw new GoogleResourceError("respuesta_no_valida", "Google devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
  }
  return valido.data;
}

/** Recorre las páginas de un listado (acotado) acumulando lo que devuelve `extraer`. */
async function paginar<T extends { nextPageToken?: string | undefined }, R>(
  pagina: (token: string | undefined) => Promise<T>,
  extraer: (p: T) => R[],
): Promise<R[]> {
  const todo: R[] = [];
  let token: string | undefined;
  for (let i = 0; i < MAX_PAGINAS; i += 1) {
    const p = await pagina(token);
    todo.push(...extraer(p));
    token = p.nextPageToken;
    if (!token) break;
  }
  return todo;
}

export interface ResourceScope {
  workspaceId: string;
  siteId: string;
  accountId: string;
}

export async function listGa4Properties(deps: GoogleResourceDeps, input: ResourceScope): Promise<Ga4Property[]> {
  await cuentaDeGoogle(deps, input.workspaceId, input.accountId, "ga4");
  const resumenes = await paginar(
    (t) => pedir(deps, input, input.accountId, `https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200${t ? `&pageToken=${encodeURIComponent(t)}` : ""}`, accountSummaries),
    (p) => p.accountSummaries,
  );
  return resumenes.flatMap((cuenta) =>
    cuenta.propertySummaries.map((p) => ({ propertyId: p.property.slice("properties/".length), name: p.displayName, accountName: cuenta.displayName })),
  );
}

export async function listGtmContainers(deps: GoogleResourceDeps, input: ResourceScope): Promise<GtmContainer[]> {
  await cuentaDeGoogle(deps, input.workspaceId, input.accountId, "gtm");
  const cuentas = await paginar(
    (t) => pedir(deps, input, input.accountId, `https://tagmanager.googleapis.com/tagmanager/v2/accounts${t ? `?pageToken=${encodeURIComponent(t)}` : ""}`, gtmAccounts),
    (p) => p.account,
  );
  const contenedores: GtmContainer[] = [];
  for (const cuenta of cuentas) {
    const lista = await paginar(
      (t) => pedir(deps, input, input.accountId, `https://tagmanager.googleapis.com/tagmanager/v2/accounts/${cuenta.accountId}/containers${t ? `?pageToken=${encodeURIComponent(t)}` : ""}`, gtmContainers),
      (p) => p.container,
    );
    for (const c of lista) {
      contenedores.push({ resourceId: `accounts/${c.accountId}/containers/${c.containerId}`, accountId: c.accountId, containerId: c.containerId, name: c.name, publicId: c.publicId, domains: c.domainName });
    }
  }
  return contenedores;
}

export async function listSearchConsoleSites(deps: GoogleResourceDeps, input: ResourceScope): Promise<SearchConsoleSite[]> {
  await cuentaDeGoogle(deps, input.workspaceId, input.accountId, "search_console");
  const { siteEntry } = await pedir(deps, input, input.accountId, "https://searchconsole.googleapis.com/webmasters/v3/sites", gscSites);
  return siteEntry.filter((s) => s.permissionLevel !== "siteUnverifiedUser");
}

/** Datos del recurso que se guardan en la conexión. */
interface RecursoResuelto {
  label: string;
  meta: Record<string, unknown>;
  dayBasis: string | null;
}

/**
 * Identificadores `G-` de los flujos web de la propiedad, para que el comprobador de etiquetas detecte un `G-`
 * distinto del enlazado. Es un dato accesorio: si la lectura falla, la propiedad se enlaza igualmente sin ellos.
 */
async function medicionesWeb(deps: GoogleResourceDeps, input: ResourceScope, resourceId: string): Promise<string[]> {
  try {
    const flujos = await paginar(
      (token) => pedir(deps, input, input.accountId, `https://analyticsadmin.googleapis.com/v1beta/properties/${resourceId}/dataStreams${token ? `?pageToken=${encodeURIComponent(token)}` : ""}`, dataStreams),
      (pagina) => pagina.dataStreams,
    );
    const ids = flujos.map((f) => f.webStreamData?.measurementId ?? "").filter((id) => MEASUREMENT_ID.test(id));
    return [...new Set(ids)].slice(0, 20);
  } catch {
    return [];
  }
}

async function resolverGa4(deps: GoogleResourceDeps, input: ResourceScope, resourceId: string): Promise<RecursoResuelto> {
  const p = await pedir(deps, input, input.accountId, `https://analyticsadmin.googleapis.com/v1beta/properties/${resourceId}`, propertyDetail);
  // La zona horaria fija la base del día de las métricas: sin una zona válida no se enlaza.
  if (!TIMEZONE.test(p.timeZone)) throw new GoogleResourceError("zona_no_valida", "La propiedad de GA4 no tiene una zona horaria válida. Revísala en Analytics e inténtalo de nuevo.");
  const measurementIds = await medicionesWeb(deps, input, resourceId);
  return { label: p.displayName || `Propiedad ${resourceId}`, meta: { timeZone: p.timeZone, currencyCode: p.currencyCode, ...(measurementIds.length > 0 ? { measurementIds } : {}) }, dayBasis: `ga4:${p.timeZone}` };
}

async function resolverGtm(deps: GoogleResourceDeps, input: ResourceScope, resourceId: string): Promise<RecursoResuelto> {
  const c = await pedir(deps, input, input.accountId, `https://tagmanager.googleapis.com/tagmanager/v2/${resourceId}`, gtmContainer);
  return { label: c.name || c.publicId || resourceId, meta: { publicId: c.publicId, domains: c.domainName, usageContext: c.usageContext }, dayBasis: null };
}

async function resolverSearchConsole(deps: GoogleResourceDeps, input: ResourceScope, resourceId: string): Promise<RecursoResuelto> {
  const sitio = (await listSearchConsoleSites(deps, input)).find((s) => s.siteUrl === resourceId);
  if (!sitio) throw new GoogleResourceError("recurso_no_disponible", "Esa propiedad de Search Console no está disponible para esta cuenta o no está verificada.");
  return { label: sitio.siteUrl, meta: { permissionLevel: sitio.permissionLevel }, dayBasis: "gsc:PT" };
}

const RESOLVEDORES = { ga4: resolverGa4, gtm: resolverGtm, search_console: resolverSearchConsole } as const;

const ayerUtc = (ahora: Date) => new Date(ahora.getTime() - 86_400_000).toISOString().slice(0, 10);
const haceUtc = (ahora: Date, dias: number) => new Date(ahora.getTime() - dias * 86_400_000).toISOString().slice(0, 10);

export interface LinkInput extends ResourceScope {
  source: GoogleSource;
  resourceId: string;
}

/**
 * Enlaza un recurso de Google a una web. Comprueba módulo, cuenta del espacio y recurso (por el requester)
 * antes de guardar; crea o actualiza la conexión y pide el relleno inicial solo con un `INSERT` en
 * `sync_request` (GA4 y Search Console; GTM no guarda métricas). Nada se escribe en Google.
 */
export async function linkGoogleResource(deps: GoogleResourceDeps, input: LinkInput): Promise<{ connection: ConnectionSummary; backfillRequested: boolean }> {
  if (!RECURSO_VALIDO[input.source].test(input.resourceId)) {
    throw new GoogleResourceError("recurso_no_disponible", "El recurso elegido no tiene un identificador válido. Vuelve a elegirlo de la lista.");
  }
  const data = deps.getData(input.workspaceId);
  if (!(await data.sites.get(input.siteId))) throw new SiteNotFoundError();
  await cuentaDeGoogle(deps, input.workspaceId, input.accountId, input.source);

  const recurso = await RESOLVEDORES[input.source](deps, input, input.resourceId);
  const connection = await data.connections.link({
    siteId: input.siteId,
    source: input.source,
    providerAccountId: input.accountId,
    resourceId: input.resourceId,
    resourceLabel: recurso.label,
    resourceMeta: recurso.meta,
    dayBasis: recurso.dayBasis,
  });
  let backfillRequested = false;
  if (input.source !== "gtm") {
    const ahora = (deps.now ?? (() => new Date()))();
    await data.syncRequests.create({
      siteId: input.siteId,
      source: input.source,
      kind: "relleno",
      range: { rangeFrom: haceUtc(ahora, BACKFILL_DAYS), rangeTo: ayerUtc(ahora) },
    });
    backfillRequested = true;
  }
  (deps.logger ?? getLogger()).info({ evento: "google.recursos.enlazado", workspaceId: input.workspaceId, siteId: input.siteId, fuente: input.source, connectionId: connection.id, relleno: backfillRequested }, "Recurso de Google enlazado");
  return { connection, backfillRequested };
}

/**
 * Desvincula una fuente de Google: la conexión pasa a `revoked`, conserva las métricas y deja de leer. Los
 * trabajos y solicitudes pendientes no llegan a salir: el motor comprueba la conexión antes de cada petición.
 */
export async function unlinkGoogleResource(deps: GoogleResourceDeps, input: { workspaceId: string; connectionId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const conexion = await data.connections.get(input.connectionId);
  if (!conexion || !(conexion.source in SCOPE_DE)) throw new ConnectionNotFoundError();
  await data.connections.setStatus(conexion.id, "revoked");
  (deps.logger ?? getLogger()).info({ evento: "google.recursos.desvinculado", workspaceId: input.workspaceId, siteId: conexion.siteId, fuente: conexion.source, connectionId: conexion.id }, "Recurso de Google desvinculado");
}
