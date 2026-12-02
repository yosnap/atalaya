import { forWorkspace } from "../../db";
import { workerDb } from "../../db/test/helpers";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { adsDayBasis, type AdPlatform } from "../../../shared/campaigns";

const PROVEEDOR = { google_ads: "google", meta_ads: "meta", tiktok_ads: "tiktok" } as const;

/** Espacio con una web, el módulo de campañas activo y una cuenta publicitaria ligada con su conexión. */
export async function seedAdsSite(platform: AdPlatform, opciones: { externalId: string; currency?: string; timeZone?: string; modulo?: boolean; loginCustomerId?: string; sobre?: Awaited<ReturnType<typeof seedSpaceWithSite>> }) {
  const s = opciones.sobre ?? (await seedSpaceWithSite());
  if (opciones.modulo !== false) {
    await s.data.modules.setForWorkspace("campanas", true);
    await s.data.modules.setForSite(s.site.id, "campanas", true);
  }
  const currency = opciones.currency ?? "EUR";
  const timeZone = opciones.timeZone ?? "Europe/Madrid";
  const proveedor = await s.data.providerAccounts.create({ provider: PROVEEDOR[platform], label: "Anuncios", credentials: "{}" });
  const cuenta = await s.data.adAccounts.upsertDiscovered({
    providerAccountId: proveedor.id, platform, externalId: opciones.externalId, currencyCode: currency, timeZone, ...(opciones.loginCustomerId ? { loginCustomerId: opciones.loginCustomerId } : {}),
  });
  await s.data.adAccounts.linkToSite(cuenta.id, s.site.id);
  const conexion = await s.data.connections.link({
    siteId: s.site.id, source: platform, providerAccountId: proveedor.id, resourceId: opciones.externalId, resourceLabel: "Cuenta", resourceMeta: {}, dayBasis: adsDayBasis(timeZone, currency),
  });
  const lectura = forWorkspace(workerDb(), s.workspaceId);
  return { ...s, cuenta, conexion, lectura, alcance: { workspaceId: s.workspaceId, siteId: s.site.id, connectionId: conexion.id } };
}
