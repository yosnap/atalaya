import type { ConnectorRequest, ConnectorTransport } from "./connector";
import {
  ADS_REPORT_MAX_BYTES,
  ADS_REPORT_TIMEOUT_MS,
  ADS_REST_MAX_BYTES,
  ADS_REST_TIMEOUT_MS,
  ECB_HOST,
  GOOGLE_ADS_API_VERSION,
  GOOGLE_ADS_HOST,
  META_GRAPH_API_VERSION,
  META_GRAPH_HOST,
  TIKTOK_API_VERSION,
  TIKTOK_HOST,
} from "./ads/constants";
import { isIssuedSpendPermit, SpendPermitRequiredError } from "./spend-permit";

type ReadMethod = "GET" | "POST";

/** Una llamada de lectura permitida: host, método y ruta cerrados, con los límites de esa llamada. */
export interface ReadEndpoint {
  id: string;
  host: string;
  method: ReadMethod;
  /** Ruta completa (sin consulta) que debe cumplirse. */
  path: RegExp;
  /** Ruta concreta de ejemplo que `path` debe aceptar; la usa la prueba de enumeración. */
  example: string;
  timeoutMs: number;
  maxBytes: number;
  /** Llamada con coste: no sale sin un permiso de gasto emitido por el presupuesto. */
  paid?: true;
}

const KB = 1024;
const MB = 1024 * KB;
/** Familias de modelo de la API de respuestas de LLM. */
const LLM_FAMILIES = "(?:chat_gpt|claude|gemini|perplexity)";
const SEG = "[^/?#]+";
const GOOGLE_ADS = `/${GOOGLE_ADS_API_VERSION}`;
const META = `/${META_GRAPH_API_VERSION.replace(".", "\\.")}`;
const TIKTOK = `/open_api/${TIKTOK_API_VERSION.replace(".", "\\.")}`;

function endpoint(id: string, host: string, method: ReadMethod, path: string, example: string, timeoutMs: number, maxBytes: number, paid?: true): ReadEndpoint {
  return { id, host, method, path: new RegExp(`^${path}$`), example, timeoutMs, maxBytes, ...(paid ? { paid } : {}) };
}

/**
 * Lista cerrada de llamadas de lectura de las plataformas. Lo que no está aquí no sale: otro host,
 * otra ruta u otro método se rechaza antes de tocar la red. Los hosts dinámicos (CRMDev) se añaden
 * por conexión con `withReadAllowlist(transport, extra)`.
 */
export const READ_ENDPOINTS: readonly ReadEndpoint[] = [
  endpoint("ga4.runReport", "analyticsdata.googleapis.com", "POST", `/v1beta/properties/${SEG}:runReport`, "/v1beta/properties/123456:runReport", 20_000, 2 * MB),
  endpoint("ga4.accountSummaries", "analyticsadmin.googleapis.com", "GET", "/v1beta/accountSummaries", "/v1beta/accountSummaries", 10_000, 512 * KB),
  endpoint("ga4.property", "analyticsadmin.googleapis.com", "GET", `/v1beta/properties/${SEG}`, "/v1beta/properties/123456", 10_000, 64 * KB),
  endpoint("ga4.dataStreams", "analyticsadmin.googleapis.com", "GET", `/v1beta/properties/${SEG}/dataStreams`, "/v1beta/properties/123456/dataStreams", 10_000, 256 * KB),
  endpoint("gtm.accounts", "tagmanager.googleapis.com", "GET", "/tagmanager/v2/accounts", "/tagmanager/v2/accounts", 10_000, 256 * KB),
  endpoint("gtm.containers", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers`, "/tagmanager/v2/accounts/1/containers", 10_000, 256 * KB),
  endpoint("gtm.container", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}`, "/tagmanager/v2/accounts/1/containers/2", 10_000, 64 * KB),
  endpoint("gtm.liveVersion", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/versions:live`, "/tagmanager/v2/accounts/1/containers/2/versions:live", 15_000, 4 * MB),
  endpoint("gtm.latestVersionHeader", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/version_headers:latest`, "/tagmanager/v2/accounts/1/containers/2/version_headers:latest", 10_000, 64 * KB),
  // Versión concreta del contenedor: hace falta para previsualizar y publicar una versión ya creada.
  endpoint("gtm.version", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/versions/${SEG}`, "/tagmanager/v2/accounts/1/containers/2/versions/3", 20_000, 4 * MB),
  endpoint("gtm.workspaces", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/workspaces`, "/tagmanager/v2/accounts/1/containers/2/workspaces", 10_000, 256 * KB),
  endpoint("gtm.workspaceStatus", "tagmanager.googleapis.com", "GET", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/workspaces/${SEG}/status`, "/tagmanager/v2/accounts/1/containers/2/workspaces/3/status", 15_000, MB),
  endpoint("gsc.sites", "searchconsole.googleapis.com", "GET", "/webmasters/v3/sites", "/webmasters/v3/sites", 10_000, 256 * KB),
  endpoint("gsc.query", "searchconsole.googleapis.com", "POST", `/webmasters/v3/sites/${SEG}/searchAnalytics/query`, "/webmasters/v3/sites/sc-domain%3Aejemplo.com/searchAnalytics/query", 20_000, 2 * MB),
  endpoint("google.token", "oauth2.googleapis.com", "POST", "/token", "/token", 10_000, 16 * KB),
  // Excepción comentada: es la única llamada que no lee. Revoca el token de la propia cuenta al desconectarla y no toca datos de Google.
  endpoint("google.revoke", "oauth2.googleapis.com", "POST", "/revoke", "/revoke", 10_000, 16 * KB),
  endpoint("google.userinfo", "openidconnect.googleapis.com", "GET", "/v1/userinfo", "/v1/userinfo", 10_000, 16 * KB),
  endpoint("cloudflare.verify", "api.cloudflare.com", "GET", "/client/v4/user/tokens/verify", "/client/v4/user/tokens/verify", 10_000, 16 * KB),
  endpoint("cloudflare.zones", "api.cloudflare.com", "GET", "/client/v4/zones", "/client/v4/zones", 10_000, 512 * KB),
  endpoint("cloudflare.graphql", "api.cloudflare.com", "POST", "/client/v4/graphql", "/client/v4/graphql", 20_000, 2 * MB),
  endpoint("gsc.sitemaps", "searchconsole.googleapis.com", "GET", `/webmasters/v3/sites/${SEG}/sitemaps`, "/webmasters/v3/sites/sc-domain%3Aejemplo.com/sitemaps", 10_000, 512 * KB),
  // Inspección de URL: aunque es POST, solo lee el estado de indexación.
  endpoint("gsc.urlInspection", "searchconsole.googleapis.com", "POST", "/v1/urlInspection/index:inspect", "/v1/urlInspection/index:inspect", 20_000, 512 * KB),
  endpoint("crux.queryRecord", "chromeuxreport.googleapis.com", "POST", "/v1/records:queryRecord", "/v1/records:queryRecord", 30_000, 2 * MB),
  endpoint("psi.runPagespeed", "pagespeedonline.googleapis.com", "GET", "/pagespeedonline/v5/runPagespeed", "/pagespeedonline/v5/runPagespeed", 30_000, 2 * MB),
  // DataForSEO. `user_data` es gratuita; las demás cuestan y exigen permiso de gasto, salvo las de lectura de resultados ya pagados.
  // user_data devuelve metadatos de la cuenta (saldo, historial de movimientos): crece con la cuenta,
  // medido en una cuenta real a más de 64 KB el 05/12/2026; se acota como las demás de metadatos.
  endpoint("dataforseo.userData", "api.dataforseo.com", "GET", "/v3/appendix/user_data", "/v3/appendix/user_data", 20_000, 256 * KB),
  endpoint("dataforseo.serpLive", "api.dataforseo.com", "POST", "/v3/serp/google/organic/live/regular", "/v3/serp/google/organic/live/regular", 20_000, MB, true),
  // Investigación de palabras clave: Labs (sugerencias y relacionadas) y Keywords Data (volumen).
  endpoint("dataforseo.keywordSuggestions", "api.dataforseo.com", "POST", "/v3/dataforseo_labs/google/keyword_suggestions/live", "/v3/dataforseo_labs/google/keyword_suggestions/live", 30_000, 4 * MB, true),
  endpoint("dataforseo.relatedKeywords", "api.dataforseo.com", "POST", "/v3/dataforseo_labs/google/related_keywords/live", "/v3/dataforseo_labs/google/related_keywords/live", 30_000, 4 * MB, true),
  // Search Console «Enriquecer»: volumen, CPC, dificultad, competencia e intención de las consultas elegidas.
  endpoint("dataforseo.keywordOverview", "api.dataforseo.com", "POST", "/v3/dataforseo_labs/google/keyword_overview/live", "/v3/dataforseo_labs/google/keyword_overview/live", 30_000, 2 * MB, true),
  endpoint("dataforseo.searchVolume", "api.dataforseo.com", "POST", "/v3/keywords_data/google_ads/search_volume/live", "/v3/keywords_data/google_ads/search_volume/live", 30_000, 2 * MB, true),
  endpoint("dataforseo.onPageTaskPost", "api.dataforseo.com", "POST", "/v3/on_page/task_post", "/v3/on_page/task_post", 20_000, 256 * KB, true),
  endpoint("dataforseo.onPageTasksReady", "api.dataforseo.com", "GET", "/v3/on_page/tasks_ready", "/v3/on_page/tasks_ready", 20_000, 256 * KB),
  endpoint("dataforseo.onPageSummary", "api.dataforseo.com", "GET", `/v3/on_page/summary/${SEG}`, "/v3/on_page/summary/00000000-0000-0000-0000-000000000000", 20_000, 512 * KB),
  endpoint("dataforseo.onPagePages", "api.dataforseo.com", "POST", "/v3/on_page/pages", "/v3/on_page/pages", 30_000, 4 * MB),
  endpoint("dataforseo.onPageLinks", "api.dataforseo.com", "POST", "/v3/on_page/links", "/v3/on_page/links", 30_000, 4 * MB),
  endpoint("dataforseo.onPageResources", "api.dataforseo.com", "POST", "/v3/on_page/resources", "/v3/on_page/resources", 30_000, 4 * MB),
  endpoint("dataforseo.rankedKeywords", "api.dataforseo.com", "POST", "/v3/dataforseo_labs/google/ranked_keywords/live", "/v3/dataforseo_labs/google/ranked_keywords/live", 30_000, 2 * MB, true),
  endpoint("dataforseo.backlinksSummary", "api.dataforseo.com", "POST", "/v3/backlinks/summary/live", "/v3/backlinks/summary/live", 30_000, 512 * KB, true),
  endpoint("dataforseo.backlinksReferringDomains", "api.dataforseo.com", "POST", "/v3/backlinks/referring_domains/live", "/v3/backlinks/referring_domains/live", 30_000, 4 * MB, true),
  // Visibilidad en IA: respuestas de modelos de lenguaje. `task_post` es la única que cobra; recoger resultados es gratis.
  endpoint("dataforseo.llmTaskPost", "api.dataforseo.com", "POST", `/v3/ai_optimization/${LLM_FAMILIES}/llm_responses/task_post`, "/v3/ai_optimization/chat_gpt/llm_responses/task_post", 20_000, 256 * KB, true),
  endpoint("dataforseo.llmTasksReady", "api.dataforseo.com", "GET", `/v3/ai_optimization/${LLM_FAMILIES}/llm_responses/tasks_ready`, "/v3/ai_optimization/chat_gpt/llm_responses/tasks_ready", 20_000, 256 * KB),
  endpoint("dataforseo.llmTaskGet", "api.dataforseo.com", "GET", `/v3/ai_optimization/${LLM_FAMILIES}/llm_responses/task_get/${SEG}`, "/v3/ai_optimization/chat_gpt/llm_responses/task_get/00000000-0000-0000-0000-000000000000", 30_000, 2 * MB),
  endpoint("clarity.liveInsights", "www.clarity.ms", "GET", "/export-data/api/v1/project-live-insights", "/export-data/api/v1/project-live-insights", 20_000, 4 * MB),
  // Campañas. Solo lectura: ninguna ruta de escritura (`:mutate`, crear o editar campañas) está en la lista.
  endpoint("googleAds.listAccessibleCustomers", GOOGLE_ADS_HOST, "GET", `${GOOGLE_ADS}/customers:listAccessibleCustomers`, `/${GOOGLE_ADS_API_VERSION}/customers:listAccessibleCustomers`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  // searchStream es POST porque lleva la consulta GAQL en el cuerpo; solo lee, y `assertReadOnlyGaql` revisa la consulta.
  endpoint("googleAds.searchStream", GOOGLE_ADS_HOST, "POST", `${GOOGLE_ADS}/customers/[0-9]{10}/googleAds:searchStream`, `/${GOOGLE_ADS_API_VERSION}/customers/1234567890/googleAds:searchStream`, ADS_REPORT_TIMEOUT_MS, ADS_REPORT_MAX_BYTES),
  endpoint("meta.adAccounts", META_GRAPH_HOST, "GET", `${META}/me/adaccounts`, `/${META_GRAPH_API_VERSION}/me/adaccounts`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("meta.adAccount", META_GRAPH_HOST, "GET", `${META}/act_[0-9]{1,20}`, `/${META_GRAPH_API_VERSION}/act_123456789`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("meta.campaigns", META_GRAPH_HOST, "GET", `${META}/act_[0-9]{1,20}/campaigns`, `/${META_GRAPH_API_VERSION}/act_123456789/campaigns`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  // Lectura de una campaña concreta: estado efectivo y presupuesto, para previsualizar un cambio antes de escribirlo.
  endpoint("meta.campaign", META_GRAPH_HOST, "GET", `${META}/[0-9]{1,25}`, `/${META_GRAPH_API_VERSION}/1234567890`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("meta.insights", META_GRAPH_HOST, "GET", `${META}/act_[0-9]{1,20}/insights`, `/${META_GRAPH_API_VERSION}/act_123456789/insights`, ADS_REPORT_TIMEOUT_MS, ADS_REPORT_MAX_BYTES),
  endpoint("meta.debugToken", META_GRAPH_HOST, "GET", `${META}/debug_token`, `/${META_GRAPH_API_VERSION}/debug_token`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("tiktok.report", TIKTOK_HOST, "GET", `${TIKTOK}/report/integrated/get/`, `/open_api/${TIKTOK_API_VERSION}/report/integrated/get/`, ADS_REPORT_TIMEOUT_MS, ADS_REPORT_MAX_BYTES),
  endpoint("tiktok.advertiserInfo", TIKTOK_HOST, "GET", `${TIKTOK}/advertiser/info/`, `/open_api/${TIKTOK_API_VERSION}/advertiser/info/`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("tiktok.authorizedAdvertisers", TIKTOK_HOST, "GET", `${TIKTOK}/oauth2/advertiser/get/`, `/open_api/${TIKTOK_API_VERSION}/oauth2/advertiser/get/`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("tiktok.campaigns", TIKTOK_HOST, "GET", `${TIKTOK}/campaign/get/`, `/open_api/${TIKTOK_API_VERSION}/campaign/get/`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  // Excepción comentada: intercambia el `auth_code` del consentimiento por el token del anunciante. No lee ni escribe datos de la cuenta.
  endpoint("tiktok.accessToken", TIKTOK_HOST, "POST", `${TIKTOK}/oauth2/access_token/`, `/open_api/${TIKTOK_API_VERSION}/oauth2/access_token/`, ADS_REST_TIMEOUT_MS, 64 * KB),
  // Excepción comentada: es la única llamada que escribe hacia fuera. Envía el correo de un informe por Resend a quien
  // ya está configurado como contacto del cliente; no lee ni modifica nada de la cuenta. Solo `POST /emails`.
  endpoint("resend.sendEmail", "api.resend.com", "POST", "/emails", "/emails", 15_000, 64 * KB),
  // Tipos de cambio públicos del BCE (XML, sin credenciales).
  endpoint("ecb.rates90d", ECB_HOST, "GET", "/stats/eurofxref/eurofxref-hist-90d\\.xml", "/stats/eurofxref/eurofxref-hist-90d.xml", ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  endpoint("ecb.ratesDaily", ECB_HOST, "GET", "/stats/eurofxref/eurofxref-daily\\.xml", "/stats/eurofxref/eurofxref-daily.xml", ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
];

/** Llamada de lectura que no está en la lista cerrada: no se hizo ninguna petición. */
export class EndpointNotAllowedError extends Error {
  constructor(readonly host: string, readonly method: string) {
    super(`Llamada fuera de la lista de lectura: ${method} ${host}.`);
    this.name = "EndpointNotAllowedError";
  }
}

/** Devuelve la entrada de la lista que cubre la petición, o `undefined`. Solo HTTPS, puerto por defecto, sin credenciales en la URL. */
export function findReadEndpoint(peticion: Pick<ConnectorRequest, "url" | "method">, extra: readonly ReadEndpoint[] = []): ReadEndpoint | undefined {
  let url: URL;
  try {
    url = new URL(peticion.url);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || url.hash !== "") return undefined;
  const metodo = peticion.method ?? "GET";
  return [...READ_ENDPOINTS, ...extra].find((e) => e.host === url.hostname && e.method === metodo && e.path.test(url.pathname));
}

/**
 * Envuelve un transporte: rechaza antes de salir lo que no esté en la lista y aplica a cada
 * llamada el tiempo y el tamaño máximos de su entrada (sin pisar los que ya fije el llamador).
 */
export function withReadAllowlist(transport: ConnectorTransport, extra: readonly ReadEndpoint[] = []): ConnectorTransport {
  return async (peticion) => {
    const permitido = findReadEndpoint(peticion, extra);
    if (!permitido) throw new EndpointNotAllowedError(safeHost(peticion.url), peticion.method ?? "GET");
    if (permitido.paid && !isIssuedSpendPermit(peticion.spendPermit)) throw new SpendPermitRequiredError(permitido.id);
    return transport({ ...peticion, timeoutMs: peticion.timeoutMs ?? permitido.timeoutMs, maxBytes: peticion.maxBytes ?? permitido.maxBytes });
  };
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "url-invalida";
  }
}
