import { describe, expect, it } from "vitest";
import { AdAccountLinkError, AdAccountNotFoundError } from "./errors";
import { createAdCampaignsRepository } from "./repositories/ad-campaigns";
import { createFxRatesRepository } from "./repositories/fx-rates";
import { adAccount } from "./schema/campaigns";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, webDb, workerDb } from "./test/helpers";

closeDatabasesAfterAll();

async function espacioConCuentaGoogle() {
  const data = await createWorkspace();
  const proveedor = await data.providerAccounts.create({ provider: "google", label: "Google" });
  const web = await data.sites.create({ name: "Web", domain: uniqueDomain() });
  const cuenta = await data.adAccounts.upsertDiscovered({
    providerAccountId: proveedor.id,
    platform: "google_ads",
    externalId: "1234567890",
    loginCustomerId: "0987654321",
    displayName: "Cuenta\nde  prueba",
    currencyCode: "USD",
    timeZone: "America/New_York",
  });
  return { data, proveedor, web, cuenta };
}

describe("cuentas publicitarias", () => {
  it("guarda moneda y zona de la cuenta, acota el nombre y reactiva una retirada", async () => {
    const { data, proveedor, cuenta } = await espacioConCuentaGoogle();
    expect(cuenta).toMatchObject({ currencyCode: "USD", timeZone: "America/New_York", status: "activa", siteId: null });
    expect(cuenta.displayName).not.toContain("\n");
    await data.adAccounts.setStatus(cuenta.id, "retirada");
    const otra = await data.adAccounts.upsertDiscovered({
      providerAccountId: proveedor.id,
      platform: "google_ads",
      externalId: "1234567890",
      currencyCode: "EUR",
      timeZone: "Europe/Madrid",
    });
    expect(otra.id).toBe(cuenta.id);
    expect(otra).toMatchObject({ status: "activa", currencyCode: "EUR" });
    expect(await data.adAccounts.list("google_ads")).toHaveLength(1);
  });

  it("rechaza identificadores y monedas con formato incorrecto", async () => {
    const { data, proveedor } = await espacioConCuentaGoogle();
    const base = { providerAccountId: proveedor.id, currencyCode: "EUR", timeZone: "Europe/Madrid" };
    await expect(data.adAccounts.upsertDiscovered({ ...base, platform: "meta_ads", externalId: "123" })).rejects.toThrow();
    await expect(data.adAccounts.upsertDiscovered({ ...base, platform: "google_ads", externalId: "123-456-7890" })).rejects.toThrow();
    await expect(data.adAccounts.upsertDiscovered({ ...base, platform: "tiktok_ads", externalId: "77", currencyCode: "eur" })).rejects.toThrow();
  });

  it("una cuenta va a una sola web y una web tiene una cuenta por plataforma", async () => {
    const { data, proveedor, web, cuenta } = await espacioConCuentaGoogle();
    const ligada = await data.adAccounts.linkToSite(cuenta.id, web.id);
    expect(ligada.siteId).toBe(web.id);
    expect((await data.adAccounts.forSite(web.id, "google_ads"))?.id).toBe(cuenta.id);
    const otraWeb = await data.sites.create({ name: "Otra", domain: uniqueDomain() });
    await expect(data.adAccounts.linkToSite(cuenta.id, otraWeb.id)).rejects.toMatchObject({ motivo: "cuenta_ligada" });
    const segunda = await data.adAccounts.upsertDiscovered({
      providerAccountId: proveedor.id,
      platform: "google_ads",
      externalId: "1111111111",
      currencyCode: "EUR",
      timeZone: "Europe/Madrid",
    });
    await expect(data.adAccounts.linkToSite(segunda.id, web.id)).rejects.toBeInstanceOf(AdAccountLinkError);
  });

  it("aísla espacios: no se ve, ni se liga, ni se enlaza con datos de otro espacio", async () => {
    const a = await espacioConCuentaGoogle();
    const b = await espacioConCuentaGoogle();
    expect(await b.data.adAccounts.get(a.cuenta.id)).toBeUndefined();
    await expect(b.data.adAccounts.linkToSite(a.cuenta.id, b.web.id)).rejects.toBeInstanceOf(AdAccountNotFoundError);
    await expect(a.data.adAccounts.linkToSite(a.cuenta.id, b.web.id)).rejects.toBeInstanceOf(AdAccountNotFoundError);
    // La base impide un enlace cruzado aunque se salte el repositorio.
    await expectPgError(
      ownerDb().insert(adAccount).values({
        workspaceId: b.data.workspaceId,
        providerAccountId: a.proveedor.id,
        platform: "google_ads",
        externalId: "2222222222",
        currencyCode: "EUR",
        timeZone: "Europe/Madrid",
      }),
      "23503",
      "ad_account_provider_account_fk",
    );
  });

  it("el rol web no puede borrar cuentas ni escribir campañas", async () => {
    const { data, cuenta } = await espacioConCuentaGoogle();
    await expectPgError(webDb().delete(adAccount), "42501");
    await expectPgError(createAdCampaignsRepository(webDb(), data.workspaceId).upsertSeen(cuenta.id, { externalId: "c1", name: "x", status: "activa" }), "42501");
  });
});

describe("campañas", () => {
  it("las escribe el trabajador, acota el nombre y actualiza sin duplicar", async () => {
    const { data, cuenta } = await espacioConCuentaGoogle();
    const escritor = createAdCampaignsRepository(workerDb(), data.workspaceId);
    const primera = await escritor.upsertSeen(cuenta.id, { externalId: "c1", name: "N".repeat(400), status: "activa" }, new Date("2026-12-01T10:00:00Z"));
    expect(primera.name).toHaveLength(300);
    const segunda = await escritor.upsertSeen(cuenta.id, { externalId: "c1", name: "Nueva", status: "pausada" }, new Date("2026-12-02T10:00:00Z"));
    expect(segunda).toMatchObject({ id: primera.id, name: "Nueva", status: "pausada" });
    expect(segunda.firstSeenAt.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(await data.adCampaigns.listForAccount(cuenta.id)).toHaveLength(1);
    await expect(escritor.upsertSeen(cuenta.id, { externalId: "c2", name: "x", status: "rara" as never })).rejects.toThrow();
  });

  it("no se pueden colgar campañas de una cuenta de otro espacio", async () => {
    const a = await espacioConCuentaGoogle();
    const b = await createWorkspace();
    await expectPgError(createAdCampaignsRepository(workerDb(), b.workspaceId).upsertSeen(a.cuenta.id, { externalId: "c1", name: "x", status: "activa" }), "23503", "ad_campaign_account_fk");
    expect(await b.adCampaigns.listForAccount(a.cuenta.id)).toEqual([]);
  });
});

describe("tipos de cambio", () => {
  it("guardan los que faltan sin pisar los existentes y no arrastran otro día", async () => {
    const repo = createFxRatesRepository(workerDb());
    const dia = "2031-03-04";
    expect(await repo.saveMissing([{ rateDate: dia, currencyCode: "USD", eurRate: "1.05230000" }])).toBe(1);
    expect(await repo.saveMissing([{ rateDate: dia, currencyCode: "USD", eurRate: "9.00000000" }, { rateDate: dia, currencyCode: "GBP", eurRate: "0.84" }])).toBe(1);
    expect(await repo.rateFor(dia, "USD")).toBe("1.05230000");
    expect(await repo.rateFor("2031-03-05", "USD")).toBeUndefined();
    expect((await repo.ratesForDay(dia, ["USD", "GBP", "JPY"])).size).toBe(2);
    await expect(repo.saveMissing([{ rateDate: dia, currencyCode: "usd", eurRate: "1" }])).rejects.toThrow();
    await expect(repo.saveMissing([{ rateDate: dia, currencyCode: "CHF", eurRate: "0" }])).rejects.toThrow();
  });
});
