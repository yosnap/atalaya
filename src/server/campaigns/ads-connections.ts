import type { AdPlatform } from "../../shared/campaigns";
import type { AnunciosWebUi } from "../../shared/anuncios-ui";
import type { WorkspaceData } from "../db";
import { GOOGLE_ADS_SCOPE, GOOGLE_ADS_TESTING_MODE_NOTICE } from "../oauth/google-config";
import { accountsWithExpiringToken } from "../oauth/token-lifecycle";

const PLATAFORMA_DE: Record<string, AdPlatform> = { google: "google_ads", meta: "meta_ads", tiktok: "tiktok_ads" };

/**
 * Estado de las conexiones de anuncios para una web: cuentas conectadas del espacio y cuentas
 * publicitarias libres o ligadas a esta web. Nunca devuelve credenciales, ni cifradas.
 */
export async function adsConnectionsView(
  data: WorkspaceData,
  web: { id: string; name: string; domain: string },
  estado: { moduloActivo: boolean; puedeGestionar: boolean; configurado: Record<AdPlatform, boolean> },
  ahora: Date = new Date(),
): Promise<AnunciosWebUi> {
  const [google, meta, tiktok, cuentas] = await Promise.all([data.providerAccounts.list("google"), data.providerAccounts.list("meta"), data.providerAccounts.list("tiktok"), data.adAccounts.list()]);
  const proveedores = [...google.filter((p) => p.scopesGranted.includes(GOOGLE_ADS_SCOPE)), ...meta, ...tiktok].map((p) => ({
    id: p.id,
    platform: PLATAFORMA_DE[p.provider]!,
    label: p.label,
    email: p.accountEmail,
    status: p.status,
    tokenExpiresAt: p.tokenExpiresAt ? p.tokenExpiresAt.toISOString() : null,
    tokenPorCaducar: accountsWithExpiringToken([p], ahora).length > 0,
  }));
  return {
    web,
    ...estado,
    proveedores,
    cuentas: cuentas
      .filter((c) => c.siteId === null || c.siteId === web.id)
      .map((c) => ({
        id: c.id,
        platform: c.platform,
        providerAccountId: c.providerAccountId,
        externalId: c.externalId,
        currency: c.currencyCode,
        timeZone: c.timeZone,
        status: c.status,
        ligadaAEstaWeb: c.siteId === web.id,
        datosExternos: { displayName: c.displayName },
      })),
    avisoModoPruebaGoogle: GOOGLE_ADS_TESTING_MODE_NOTICE,
  };
}
