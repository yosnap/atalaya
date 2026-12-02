import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { AdAccountsError, discoverAdAccounts, linkAdAccount } from "../campaigns/accounts";
import { AD_PLATFORMS } from "../../shared/campaigns";
import type { AnunciosWebUi } from "../../shared/anuncios-ui";
import { adsConnectionsView } from "../campaigns/ads-connections";
import { SiteNotFoundError } from "../db";
import { tiktokConfigFromEnv } from "../oauth/tiktok-config";
import { getWorkspaceData } from "../db";
import { connectMetaSystemUser, revokeMetaAccount } from "../oauth/meta";
import { META_RESULT_MESSAGES } from "../oauth/meta-config";
import { getAdAccountsDeps, getGoogleDeps, getGoogleTokens, getMetaDeps, getTikTokDeps } from "../oauth/runtime";
import { disconnectGoogleAccount } from "../oauth/google";
import { revokeTikTokAccount } from "../oauth/tiktok";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

async function gestorDeEspacio() {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

const entradaMeta = z.object({ token: z.string().trim().min(1, "Pega el token del usuario del sistema.").max(2000), label: z.string().trim().max(120).optional() });
const entradaCuenta = z.object({ accountId: z.uuid() });

/** Conecta Meta Ads con el token de un usuario del sistema pegado por el administrador (solo propietario o administrador). */
export const conectarMeta = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaMeta.parse(entrada))
  .handler(({ data: entrada }) =>
    // El token no se registra: solo la presencia de etiqueta.
    runUi("meta.conectar", { conEtiqueta: entrada.label !== undefined }, async () => {
      const sesion = await gestorDeEspacio();
      const { result, accountId, alcanceExcesivo } = await connectMetaSystemUser(getMetaDeps(), { userId: sesion.userId, workspaceId: sesion.workspaceId, token: entrada.token, ...(entrada.label ? { label: entrada.label } : {}) });
      return { result, message: META_RESULT_MESSAGES[result], accountId: accountId ?? null, alcanceExcesivo: alcanceExcesivo === true };
    }),
  );

/** Desconecta la cuenta de Meta del espacio; conserva las métricas. */
export const desconectarMeta = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("meta.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await revokeMetaAccount(getMetaDeps(), { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );

/** Desconecta la cuenta de TikTok del espacio; conserva las métricas. */
export const desconectarTikTok = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("tiktok.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await revokeTikTokAccount(getTikTokDeps().oauth, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );

/** Desconecta la cuenta de Google (incluido Google Ads) del espacio; conserva las métricas. */
export const desconectarGoogleAds = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google-ads.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      const tokens = getGoogleTokens();
      await disconnectGoogleAccount({ ...getGoogleDeps().oauth, ...(tokens ? { tokens } : {}) }, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );

const entradaDescubrir = z.object({ platform: z.enum(AD_PLATFORMS), accountId: z.uuid() });
const entradaVincular = z.object({ siteId: z.uuid(), adAccountId: z.uuid() });

const cuentaVista = (c: { id: string; platform: string; externalId: string; displayName: string | null; currencyCode: string; timeZone: string; status: string; siteId: string | null }) => ({
  id: c.id, platform: c.platform, externalId: c.externalId, displayName: c.displayName, currencyCode: c.currencyCode, timeZone: c.timeZone, status: c.status, siteId: c.siteId,
});

/** Cuentas publicitarias ya descubiertas en el espacio, con su moneda, su zona y la web a la que están ligadas. */
export const listarCuentasAds = createServerFn({ method: "GET" }).handler(() =>
  runUi("anuncios.cuentas", {}, async () => {
    const sesion = await requireSesionDePanel();
    return { cuentas: (await getWorkspaceData(sesion.workspaceId, "web").adAccounts.list()).map(cuentaVista) };
  }),
);

/** Busca las cuentas publicitarias que ve una cuenta conectada y guarda su moneda y su zona. Solo lee. */
export const descubrirCuentasAds = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDescubrir.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("anuncios.descubrir", entrada, async () => {
      const sesion = await gestorDeEspacio();
      try {
        const cuentas = await discoverAdAccounts(getAdAccountsDeps(), { workspaceId: sesion.workspaceId, platform: entrada.platform, providerAccountId: entrada.accountId });
        return { cuentas: cuentas.map(cuentaVista), error: null };
      } catch (error) {
        if (error instanceof AdAccountsError) return { cuentas: [], error: { code: error.code, message: error.message } };
        throw error;
      }
    }),
  );

/** Liga una cuenta publicitaria a una web y pide el relleno de 30 días. */
export const vincularCuentaAds = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaVincular.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("anuncios.vincular", entrada, async () => {
      const sesion = await gestorDeEspacio();
      const r = await linkAdAccount(getAdAccountsDeps(), { workspaceId: sesion.workspaceId, siteId: entrada.siteId, adAccountId: entrada.adAccountId });
      return { adAccount: cuentaVista(r.adAccount), connectionId: r.connectionId };
    }),
  );

/** Conexiones de anuncios y cuentas publicitarias de una web, sin credenciales de ningún tipo. */
export const getAnunciosWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid() }).parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<AnunciosWebUi>("anuncios.leer", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionDePanel();
      const web = await sesion.data.sites.get(entrada.siteId);
      if (!web) throw new SiteNotFoundError();
      const google = getGoogleDeps().oauth;
      return adsConnectionsView(
        sesion.data,
        { id: web.id, name: web.name, domain: web.domain },
        {
          moduloActivo: await sesion.data.modules.isActive("campanas", web.id),
          puedeGestionar: esGestorDeEspacio(sesion.role),
          configurado: { google_ads: google.config !== undefined && google.adsEnabled === true, meta_ads: getMetaDeps().app !== undefined, tiktok_ads: tiktokConfigFromEnv() !== undefined },
        },
      );
    }),
  );
