import { describe, expect, it } from "vitest";
import { GOOGLE_ADS_SCOPE, GOOGLE_ADS_TESTING_MODE_NOTICE } from "../oauth/google-config";
import { closeDatabasesAfterAll } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { adsConnectionsView } from "./ads-connections";

closeDatabasesAfterAll();

const TOKEN = "EAAB-token-secreto-de-prueba-123456";
const AHORA = new Date("2026-12-10T10:00:00Z");
const config = { google_ads: true, meta_ads: true, tiktok_ads: true };

describe("adsConnectionsView", () => {
  it("marca en el servidor el token por caducar y nunca devuelve credenciales", async () => {
    const s = await seedSpaceWithSite();
    const web = { id: s.site.id, name: s.site.name, domain: s.site.domain };
    const caduca = await s.data.providerAccounts.create({ provider: "tiktok", label: "TikTok", credentials: JSON.stringify({ access_token: TOKEN }), tokenExpiresAt: new Date("2026-12-12T00:00:00Z") });
    const lejos = await s.data.providerAccounts.create({ provider: "meta", label: "Meta", credentials: JSON.stringify({ access_token: TOKEN }), tokenExpiresAt: new Date("2027-03-01T00:00:00Z") });
    await s.data.providerAccounts.create({ provider: "google", label: "Solo analíticas", scopesGranted: ["openid"], credentials: JSON.stringify({ access_token: TOKEN }) });
    const ads = await s.data.providerAccounts.create({ provider: "google", label: "Ads", scopesGranted: [GOOGLE_ADS_SCOPE], credentials: JSON.stringify({ access_token: TOKEN, refresh_token: TOKEN }) });
    const libre = await s.data.adAccounts.upsertDiscovered({ providerAccountId: lejos.id, platform: "meta_ads", externalId: "act_1", currencyCode: "USD", timeZone: "America/New_York" });

    const vista = await adsConnectionsView(s.data, web, { moduloActivo: true, puedeGestionar: true, configurado: config }, AHORA);

    expect(vista.proveedores.find((p) => p.id === caduca.id)?.tokenPorCaducar).toBe(true);
    expect(vista.proveedores.find((p) => p.id === lejos.id)?.tokenPorCaducar).toBe(false);
    expect(vista.proveedores.map((p) => p.id)).toContain(ads.id);
    expect(vista.proveedores).toHaveLength(3);
    expect(vista.cuentas.find((c) => c.id === libre.id)).toMatchObject({ ligadaAEstaWeb: false, currency: "USD" });
    expect(vista.avisoModoPruebaGoogle).toBe(GOOGLE_ADS_TESTING_MODE_NOTICE);
    const texto = JSON.stringify(vista);
    expect(texto).not.toContain(TOKEN);
    expect(texto).not.toMatch(/credentials|refresh_token|access_token/i);
  });

  it("oculta las cuentas ligadas a otra web", async () => {
    const s = await seedSpaceWithSite();
    const web = { id: s.site.id, name: s.site.name, domain: s.site.domain };
    const otra = await s.data.sites.create({ name: "Otra", domain: "otra.example.com" });
    const p = await s.data.providerAccounts.create({ provider: "meta", label: "Meta", credentials: JSON.stringify({ access_token: TOKEN }) });
    const c = await s.data.adAccounts.upsertDiscovered({ providerAccountId: p.id, platform: "meta_ads", externalId: "act_9", currencyCode: "EUR", timeZone: "Europe/Madrid" });
    await s.data.adAccounts.linkToSite(c.id, otra.id);
    const vista = await adsConnectionsView(s.data, web, { moduloActivo: true, puedeGestionar: false, configurado: config }, AHORA);
    expect(vista.cuentas).toHaveLength(0);
  });
});
