import { describe, expect, it } from "vitest";
import { captureLogger, seedMember } from "../auth/test/helpers";
import { adsFixture } from "../connectors/ads/test-fixtures";
import { createRecordingTransport } from "../connectors/recording-transport";
import { forWorkspace } from "../db";
import { AdAccountLinkError, AdAccountNotFoundError } from "../db/errors";
import { closeDatabasesAfterAll, testKeyring, uniqueDomain, webDb } from "../db/test/helpers";
import { AdAccountsError, adsDayBasis, discoverAdAccounts, linkAdAccount, parseAdsDayBasis, type AdAccountsDeps } from "./accounts";

closeDatabasesAfterAll();

const TOKEN = "token-de-prueba-campanas";
const RUTAS = {
  meta: "GET graph.facebook.com/v26.0/me/adaccounts",
  tiktokLista: "GET business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/",
  tiktokInfo: "GET business-api.tiktok.com/open_api/v1.3/advertiser/info/",
  googleLista: "GET googleads.googleapis.com/v26/customers:listAccessibleCustomers",
  google1: "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream",
  google2: "POST googleads.googleapis.com/v26/customers/9876543210/googleAds:searchStream",
};

async function montar(opciones: { modulo?: boolean } = {}) {
  const miembro = await seedMember("owner");
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const data = getData(miembro.workspaceId);
  if (opciones.modulo !== false) await data.modules.setForWorkspace("campanas", true);
  const { logger, lines } = captureLogger();
  const rec = createRecordingTransport({
    [RUTAS.meta]: { body: adsFixture("meta/cuentas.json") },
    [RUTAS.tiktokLista]: { body: adsFixture("tiktok/anunciantes-autorizados.json") },
    [RUTAS.tiktokInfo]: { body: adsFixture("tiktok/anunciante.json") },
  });
  const deps: AdAccountsDeps = {
    db: webDb(),
    getData,
    transport: rec.transport,
    logger,
    tiktokApp: { appId: "app", appSecret: "secreto-de-app" },
    now: () => new Date("2026-12-02T10:00:00Z"),
  };
  const meta = await data.providerAccounts.create({ provider: "meta", label: "Meta Ads", createdBy: miembro.userId, credentials: JSON.stringify({ access_token: TOKEN }) });
  const tiktok = await data.providerAccounts.create({ provider: "tiktok", label: "TikTok Ads", createdBy: miembro.userId, credentials: JSON.stringify({ access_token: TOKEN }) });
  return { ...miembro, data, deps, rec, lines, meta, tiktok, getData };
}

describe("descubrimiento de cuentas publicitarias", () => {
  it("guarda la moneda y la zona de las cuentas de Meta y de TikTok", async () => {
    const s = await montar();
    const [cuentaMeta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    expect(cuentaMeta).toMatchObject({ externalId: "act_1234567890", currencyCode: "EUR", timeZone: "Europe/Madrid", status: "activa", siteId: null });
    const [cuentaTikTok] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "tiktok_ads", providerAccountId: s.tiktok.id });
    expect(cuentaTikTok).toMatchObject({ externalId: "7000000000001", currencyCode: "EUR", timeZone: "Europe/Madrid" });
    // Descubrir otra vez no duplica.
    await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    expect(await s.data.adAccounts.list("meta_ads")).toHaveLength(1);
    const volcado = s.lines().join("") + JSON.stringify(s.rec.calls.map((c) => c.url));
    expect(volcado).not.toContain(TOKEN);
  });

  it("descubre las cuentas de Google Ads y omite la que no se puede leer", async () => {
    const s = await montar();
    const google = await s.data.providerAccounts.create({ provider: "google", label: "Google", createdBy: s.userId, credentials: JSON.stringify({ refresh_token: "r" }) });
    const rec = createRecordingTransport({
      [RUTAS.googleLista]: { body: adsFixture("google-ads/cuentas-accesibles.json") },
      [RUTAS.google1]: { body: adsFixture("google-ads/cuenta.json") },
      [RUTAS.google2]: { status: 403, body: adsFixture("google-ads/error-cuenta-inexistente.json") },
    });
    const auth = { resolve: async () => ({ platform: "google_ads" as const, accessToken: "a", developerToken: "d" }), handleFailure: async () => undefined };
    const cuentas = await discoverAdAccounts({ ...s.deps, transport: rec.transport, auth }, { workspaceId: s.workspaceId, platform: "google_ads", providerAccountId: google.id });
    expect(cuentas.map((c) => c.externalId)).toEqual(["1234567890"]);
    expect(rec.calls.every((c) => c.method === "GET" || String(c.body).includes("FROM customer"))).toBe(true);
  });

  it("no mezcla espacios: otro espacio no ve las cuentas ni puede descubrir con una cuenta ajena", async () => {
    const a = await montar();
    await discoverAdAccounts(a.deps, { workspaceId: a.workspaceId, platform: "meta_ads", providerAccountId: a.meta.id });
    const b = await montar();
    expect(await b.data.adAccounts.list()).toHaveLength(0);
    await expect(discoverAdAccounts(b.deps, { workspaceId: b.workspaceId, platform: "meta_ads", providerAccountId: a.meta.id })).rejects.toMatchObject({ code: "cuenta_no_valida" });
    expect(b.rec.count()).toBe(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar({ modulo: false });
    await expect(discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id })).rejects.toMatchObject({ code: "modulo_apagado" });
    expect(s.rec.count()).toBe(0);
  });
});

describe("vínculo de una cuenta publicitaria con una web", () => {
  it("crea la conexión con la zona y la moneda, y pide el relleno de 30 días", async () => {
    const s = await montar();
    const [cuenta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    const r = await linkAdAccount(s.deps, { workspaceId: s.workspaceId, siteId: web.id, adAccountId: cuenta!.id });
    expect(r.adAccount.siteId).toBe(web.id);
    const [conexion] = await s.data.connections.list(web.id);
    expect(conexion).toMatchObject({ source: "meta_ads", resourceId: "act_1234567890", status: "active", dayBasis: adsDayBasis("Europe/Madrid", "EUR") });
    expect(parseAdsDayBasis(conexion!.dayBasis)).toEqual({ timeZone: "Europe/Madrid", currency: "EUR" });
    const pendientes = await s.data.syncRequests.listPending();
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0]).toMatchObject({ source: "meta_ads", kind: "relleno", rangeFrom: "2026-11-02", rangeTo: "2026-12-01" });
  });

  it("volver a vincular la misma cuenta no duplica la conexión ni el relleno pendiente", async () => {
    const s = await montar();
    const [cuenta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    await linkAdAccount(s.deps, { workspaceId: s.workspaceId, siteId: web.id, adAccountId: cuenta!.id });
    await linkAdAccount(s.deps, { workspaceId: s.workspaceId, siteId: web.id, adAccountId: cuenta!.id });
    expect(await s.data.connections.list(web.id)).toHaveLength(1);
    expect(await s.data.syncRequests.listPending()).toHaveLength(1);
  });

  it("el relleno se calcula con el día de la zona de la cuenta, no con el de UTC", async () => {
    const s = await montar();
    const [cuenta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    // 23:30 UTC del 2 de diciembre ya es 3 de diciembre en Madrid.
    await linkAdAccount({ ...s.deps, now: () => new Date("2026-12-02T23:30:00Z") }, { workspaceId: s.workspaceId, siteId: web.id, adAccountId: cuenta!.id });
    expect((await s.data.syncRequests.listPending())[0]).toMatchObject({ rangeFrom: "2026-11-03", rangeTo: "2026-12-02" });
  });

  it("redescubrir una cuenta no la quita de la conexión activa que ya la tiene", async () => {
    const s = await montar();
    const [cuenta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    const otra = await s.data.providerAccounts.create({ provider: "meta", label: "Otra", scopesGranted: ["ads_read"], createdBy: s.userId, credentials: "{}", externalId: "otro-usuario" });
    const vuelta = await s.data.adAccounts.upsertDiscovered({ providerAccountId: otra.id, platform: "meta_ads", externalId: cuenta!.externalId, currencyCode: cuenta!.currencyCode, timeZone: cuenta!.timeZone });
    expect(vuelta.providerAccountId).toBe(s.meta.id);
  });

  it("una cuenta solo va a una web y una web solo tiene una cuenta por plataforma", async () => {
    const s = await montar();
    const [cuenta] = await discoverAdAccounts(s.deps, { workspaceId: s.workspaceId, platform: "meta_ads", providerAccountId: s.meta.id });
    const web1 = await s.data.sites.create({ name: "Web 1", domain: uniqueDomain() });
    const web2 = await s.data.sites.create({ name: "Web 2", domain: uniqueDomain() });
    await linkAdAccount(s.deps, { workspaceId: s.workspaceId, siteId: web1.id, adAccountId: cuenta!.id });
    await expect(linkAdAccount(s.deps, { workspaceId: s.workspaceId, siteId: web2.id, adAccountId: cuenta!.id })).rejects.toBeInstanceOf(AdAccountLinkError);
  });

  it("una cuenta de otro espacio no se puede vincular", async () => {
    const a = await montar();
    const [ajena] = await discoverAdAccounts(a.deps, { workspaceId: a.workspaceId, platform: "meta_ads", providerAccountId: a.meta.id });
    const b = await montar();
    const web = await b.data.sites.create({ name: "Web", domain: uniqueDomain() });
    await expect(linkAdAccount(b.deps, { workspaceId: b.workspaceId, siteId: web.id, adAccountId: ajena!.id })).rejects.toBeInstanceOf(AdAccountsError);
    expect(await b.data.connections.list(web.id)).toHaveLength(0);
    expect(await a.data.adAccounts.get(ajena!.id)).toMatchObject({ siteId: null });
  });
});
void AdAccountNotFoundError;
