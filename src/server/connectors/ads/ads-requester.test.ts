import { describe, expect, it } from "vitest";
import { crearDepurador } from "../../redact";
import { EndpointNotAllowedError, READ_ENDPOINTS, findReadEndpoint, withReadAllowlist } from "../read-endpoints";
import { ModuleDisabledError } from "../connector";
import { createRecordingTransport } from "../recording-transport";
import { AuthExpiredError, NotFoundError, PermissionDeniedError, QuotaExceededError, RequestRejectedError, ResponseTooLargeError } from "../source-reader";
import type { AdsCredentials } from "./ads-requester";
import { appSecretProof, classifyAdsResponse, createAdsRequester, safeNextUrl } from "./ads-requester";
import { ADS_REPORT_MAX_BYTES, ADS_REST_MAX_BYTES } from "./constants";
import { UnsafeGaqlError, assertReadOnlyGaql, campaignBudgetQuery, campaignForWriteQuery, campaignReportQuery } from "./gaql";
import { adsFixture } from "./test-fixtures";

const scope = { workspaceId: "e1" };
const TOKEN_GOOGLE = "ya29.CANARIO-token-google-ads-1234567890";
const DEV_TOKEN = "CanarioDevToken1234567890ab";
const TOKEN_META = "EAACanarioMetaToken1234567890abcdef";
const SECRETO_META = "canario-secreto-app-meta-0123456789";
const TOKEN_TIKTOK = "canario-tiktok-token-0123456789abcdef";
const GOOGLE: AdsCredentials = { platform: "google_ads", accessToken: TOKEN_GOOGLE, developerToken: DEV_TOKEN, loginCustomerId: "0987654321" };
const META: AdsCredentials = { platform: "meta_ads", accessToken: TOKEN_META, appSecret: SECRETO_META };
const TIKTOK: AdsCredentials = { platform: "tiktok_ads", accessToken: TOKEN_TIKTOK };
const URL_GOOGLE = "https://googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream";
const URL_META = "https://graph.facebook.com/v26.0/act_123456789/insights?level=campaign";
const URL_TIKTOK = "https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/?advertiser_id=77";
const consulta = JSON.stringify({ query: campaignReportQuery("2026-11-29", "2026-11-30") });

function montar(fixtures: Parameters<typeof createRecordingTransport>[0] = {}, activo = true) {
  const rec = createRecordingTransport(fixtures);
  return { rec, pedir: createAdsRequester({ transport: rec.transport, isActive: () => activo }) };
}

describe("lista cerrada de campañas", () => {
  it.each([
    ["mutate de Google Ads", "POST", "https://googleads.googleapis.com/v26/customers/1234567890/googleAds:mutate"],
    ["mutate de campañas", "POST", "https://googleads.googleapis.com/v26/customers/1234567890/campaigns:mutate"],
    ["cliente sin diez dígitos", "POST", "https://googleads.googleapis.com/v26/customers/abc/googleAds:searchStream"],
    ["versión retirada de Google Ads", "POST", "https://googleads.googleapis.com/v14/customers/1234567890/googleAds:searchStream"],
    ["crear campaña en Meta", "POST", "https://graph.facebook.com/v26.0/act_123456789/campaigns"],
    ["crear anuncio en Meta", "POST", "https://graph.facebook.com/v26.0/act_123456789/ads"],
    ["editar campaña en Meta", "POST", "https://graph.facebook.com/v26.0/5001"],
    ["conjuntos de anuncios en Meta", "GET", "https://graph.facebook.com/v26.0/act_123456789/adsets"],
    ["actualizar campaña en TikTok", "POST", "https://business-api.tiktok.com/open_api/v1.3/campaign/update/"],
    ["crear campaña en TikTok", "POST", "https://business-api.tiktok.com/open_api/v1.3/campaign/create/"],
    ["informe de TikTok por POST", "POST", "https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/"],
    ["otro fichero del BCE", "GET", "https://www.ecb.europa.eu/stats/eurofxref/otra.xml"],
  ] as const)("rechaza antes de salir: %s", async (_c, method, url) => {
    const { transport, calls } = createRecordingTransport();
    await expect(withReadAllowlist(transport)({ url, method })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    expect(calls).toHaveLength(0);
  });

  it("los informes tienen 30 s y 8 MB y el resto 15 s y 1 MB", () => {
    for (const id of ["googleAds.searchStream", "meta.insights", "tiktok.report"]) {
      expect(READ_ENDPOINTS.find((e) => e.id === id), id).toMatchObject({ timeoutMs: 30_000, maxBytes: ADS_REPORT_MAX_BYTES });
    }
    for (const id of ["googleAds.listAccessibleCustomers", "meta.adAccounts", "meta.campaigns", "tiktok.campaigns", "ecb.rates90d"]) {
      expect(READ_ENDPOINTS.find((e) => e.id === id), id).toMatchObject({ timeoutMs: 15_000, maxBytes: ADS_REST_MAX_BYTES });
    }
    expect(findReadEndpoint({ url: URL_GOOGLE, method: "POST" })?.id).toBe("googleAds.searchStream");
  });
});

describe("consultas GAQL", () => {
  it("acepta las consultas del servidor y rechaza escritura, varias sentencias y recursos fuera de la lista", () => {
    expect(() => assertReadOnlyGaql(campaignReportQuery("2026-11-29", "2026-11-30"))).not.toThrow();
    // `campaign_budget` sí se lee (hace falta para previsualizar un cambio de presupuesto), pero solo con SELECT.
    expect(() => assertReadOnlyGaql(campaignBudgetQuery("555"))).not.toThrow();
    expect(() => assertReadOnlyGaql(campaignForWriteQuery("555"))).not.toThrow();
    for (const mala of ["mutate campaign", "SELECT campaign.id FROM campaign; SELECT 1", "SELECT campaign.id FROM ad_group_ad", "SELECT x FROM campaign WHERE y = 'update'", "UPDATE campaign SET x = 1"]) {
      expect(() => assertReadOnlyGaql(mala), mala).toThrow(UnsafeGaqlError);
    }
    expect(() => campaignReportQuery("2026-11-29'; DROP", "2026-11-30")).toThrow(UnsafeGaqlError);
  });

  it("el requester no deja salir una consulta de escritura", async () => {
    const { rec, pedir } = montar();
    await expect(pedir(scope, GOOGLE, { url: URL_GOOGLE, body: JSON.stringify({ query: "UPDATE campaign SET status = 'PAUSED'" }) })).rejects.toBeInstanceOf(UnsafeGaqlError);
    expect(rec.count()).toBe(0);
  });
});

describe("credenciales en cabeceras", () => {
  it("Google lleva Authorization, developer-token y login-customer-id; el token nunca va en la URL", async () => {
    const { rec, pedir } = montar({ "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream": { body: adsFixture("google-ads/informe-campanas.json") } });
    await pedir(scope, GOOGLE, { url: URL_GOOGLE, body: consulta });
    expect(rec.calls[0]!.headers).toMatchObject({ authorization: `Bearer ${TOKEN_GOOGLE}`, "developer-token": DEV_TOKEN, "login-customer-id": "0987654321" });
    expect(rec.calls[0]!.url).not.toContain(TOKEN_GOOGLE);
  });

  it("Meta lleva el token en Authorization y un appsecret_proof; ningún access_token en la URL", async () => {
    const { rec, pedir } = montar({ "GET graph.facebook.com/v26.0/act_123456789/insights": { body: adsFixture("meta/insights-pagina-1.json") } });
    await pedir(scope, META, { url: URL_META });
    const peticion = rec.calls[0]!;
    expect(peticion.headers?.authorization).toBe(`Bearer ${TOKEN_META}`);
    const url = new URL(peticion.url);
    expect(url.searchParams.get("access_token")).toBeNull();
    expect(url.searchParams.get("appsecret_proof")).toBe(appSecretProof(TOKEN_META, SECRETO_META));
    expect(peticion.url).not.toContain(TOKEN_META);
  });

  it("TikTok lleva Access-Token y no Authorization", async () => {
    const { rec, pedir } = montar({ "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/": { body: adsFixture("tiktok/informe-pagina-1.json") } });
    await pedir(scope, TIKTOK, { url: URL_TIKTOK });
    expect(rec.calls[0]!.headers).toMatchObject({ "access-token": TOKEN_TIKTOK });
    expect(rec.calls[0]!.headers?.authorization).toBeUndefined();
  });
});

describe("errores tipados con las respuestas de ejemplo", () => {
  const casos = [
    ["Google token caducado", "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream", 401, "google-ads/error-token-caducado.json", GOOGLE, URL_GOOGLE, AuthExpiredError],
    ["Google token de desarrollador sin aprobar", "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream", 403, "google-ads/error-token-desarrollador-no-aprobado.json", GOOGLE, URL_GOOGLE, PermissionDeniedError],
    ["Google límite", "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream", 429, "google-ads/error-limite.json", GOOGLE, URL_GOOGLE, QuotaExceededError],
    ["Meta token caducado", "GET graph.facebook.com/v26.0/act_123456789/insights", 400, "meta/error-token-caducado.json", META, URL_META, AuthExpiredError],
    ["Meta permiso", "GET graph.facebook.com/v26.0/act_123456789/insights", 403, "meta/error-permiso.json", META, URL_META, PermissionDeniedError],
    ["Meta límite", "GET graph.facebook.com/v26.0/act_123456789/insights", 400, "meta/error-limite.json", META, URL_META, QuotaExceededError],
    ["Meta cuenta inexistente", "GET graph.facebook.com/v26.0/act_123456789/insights", 400, "meta/error-cuenta-inexistente.json", META, URL_META, NotFoundError],
    ["TikTok token caducado", "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/", 200, "tiktok/error-token-caducado.json", TIKTOK, URL_TIKTOK, AuthExpiredError],
    ["TikTok token inválido", "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/", 200, "tiktok/error-token-invalido.json", TIKTOK, URL_TIKTOK, AuthExpiredError],
    ["TikTok límite", "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/", 200, "tiktok/error-limite.json", TIKTOK, URL_TIKTOK, QuotaExceededError],
    ["TikTok permiso", "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/", 200, "tiktok/error-permiso.json", TIKTOK, URL_TIKTOK, PermissionDeniedError],
  ] as const;

  it.each(casos)("%s", async (_n, ruta, status, fixture, credenciales, url, clase) => {
    const { pedir } = montar({ [ruta]: { status, body: adsFixture(fixture) } });
    const llamada = credenciales.platform === "google_ads" ? { url, body: consulta } : { url };
    const error = await pedir(scope, credenciales, llamada).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(clase);
    expect((error as Error).message).not.toContain("ejemplo de la plataforma");
  });

  it("las respuestas correctas devuelven el JSON y un cuerpo que no es JSON se rechaza", async () => {
    const buena = montar({ "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/": { body: adsFixture("tiktok/informe-pagina-1.json") } });
    expect(await buena.pedir(scope, TIKTOK, { url: URL_TIKTOK })).toMatchObject({ code: 0 });
    const rota = montar({ "GET business-api.tiktok.com/open_api/v1.3/report/integrated/get/": { body: "<html>" } });
    await expect(rota.pedir(scope, TIKTOK, { url: URL_TIKTOK })).rejects.toBeInstanceOf(RequestRejectedError);
    expect(classifyAdsResponse("meta_ads", 500, "")).toBeDefined();
  });
});

describe("paginación y tamaño", () => {
  it("paging.next solo vale para el mismo host y la misma ruta y se queda sin tokens", () => {
    const actual = "https://graph.facebook.com/v26.0/act_123456789/insights?level=campaign";
    const bueno = safeNextUrl(actual, `https://graph.facebook.com/v26.0/act_123456789/insights?after=XYZ&access_token=${TOKEN_META}`);
    expect(bueno).toContain("after=XYZ");
    expect(bueno).not.toContain(TOKEN_META);
    for (const malo of [
      "https://evil.example.com/v26.0/act_123456789/insights?after=1",
      "https://graph.facebook.com/v26.0/act_999/insights?after=1",
      "https://graph.facebook.com/v26.0/act_123456789/campaigns?after=1",
      "http://graph.facebook.com/v26.0/act_123456789/insights?after=1",
      "https://u:p@graph.facebook.com/v26.0/act_123456789/insights?after=1",
    ]) {
      expect(() => safeNextUrl(actual, malo), malo).toThrow(RequestRejectedError);
    }
  });

  it("un transporte que supera el tamaño propaga el error de tamaño sin devolver cuerpo", async () => {
    const pedir = createAdsRequester({
      isActive: () => true,
      transport: async (peticion) => {
        expect(peticion.maxBytes).toBe(ADS_REST_MAX_BYTES);
        throw new ResponseTooLargeError(peticion.maxBytes!);
      },
    });
    await expect(pedir(scope, META, { url: "https://graph.facebook.com/v26.0/act_123456789/campaigns" })).rejects.toBeInstanceOf(ResponseTooLargeError);
  });
});

describe("secretos y módulo apagado", () => {
  it("con el módulo apagado no sale ninguna petición", async () => {
    for (const [credenciales, url, body] of [[GOOGLE, URL_GOOGLE, consulta], [META, URL_META, undefined], [TIKTOK, URL_TIKTOK, undefined]] as const) {
      const { rec, pedir } = montar({}, false);
      await expect(pedir(scope, credenciales, { url, ...(body ? { body } : {}) })).rejects.toBeInstanceOf(ModuleDisabledError);
      expect(rec.count()).toBe(0);
    }
  });

  it("un fallo del transporte con los secretos en el mensaje sale sin ellos", async () => {
    const todos = [TOKEN_GOOGLE, DEV_TOKEN, TOKEN_META, SECRETO_META, appSecretProof(TOKEN_META, SECRETO_META), TOKEN_TIKTOK];
    for (const [credenciales, url, body] of [[GOOGLE, URL_GOOGLE, consulta], [META, URL_META, undefined], [TIKTOK, URL_TIKTOK, undefined]] as const) {
      const pedir = createAdsRequester({
        isActive: () => true,
        transport: async (p) => {
          throw new Error(`fallo ${p.url} ${JSON.stringify(p.headers)}`);
        },
      });
      const error = (await pedir(scope, credenciales, { url, ...(body ? { body } : {}) }).catch((e: unknown) => e)) as Error;
      for (const secreto of todos) expect(error.message, secreto).not.toContain(secreto);
    }
  });

  it("el depurador de logs oculta tokens de plataformas de anuncios en URLs, cabeceras y objetos", () => {
    const depurar = crearDepurador([]);
    const texto = JSON.stringify(
      depurar({
        url: `https://graph.facebook.com/v26.0/me?access_token=${TOKEN_META}&appsecret_proof=abcdef0123456789&x=1`,
        cabeceras: `developer-token: ${DEV_TOKEN}`,
        otro: `Access-Token: ${TOKEN_TIKTOK}`,
        error: new Error(`fallo con ${TOKEN_META}`),
      }),
    );
    for (const secreto of [TOKEN_META, DEV_TOKEN, TOKEN_TIKTOK, "abcdef0123456789"]) expect(texto, secreto).not.toContain(secreto);
    expect(texto).toContain("x=1");
  });
});
