import type { Logger } from "pino";
import { createAdsAuth } from "../connectors/ads/account-auth";
import type { ConnectorTransport } from "../connectors/connector";
import { NotFoundError } from "../connectors/source-reader";
import type { Database, ModuleName, WorkspaceData } from "../db";
import { googleConfigFromEnv } from "../oauth/google-config";
import { createGoogleTokenManager } from "../oauth/google-tokens";
import { loadAdsContext } from "../sources/ads/common";
import { accionesGtm, type ContextoGtm } from "./gtm";
import { accionesGoogleAds, type ContextoGoogleAds } from "./google-ads";
import { accionesMeta, type ContextoMeta } from "./meta";
import type { RegistroEscrituras } from "./service";

/** Patrón del identificador de un contenedor de GTM: `accounts/{cuenta}/containers/{contenedor}`. */
export const CONTENEDOR_GTM = /^accounts\/[^/]+\/containers\/[^/]+$/;

export interface WriteRuntimeDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
}

/**
 * Registro de escrituras montado sobre las conexiones reales del espacio: busca la conexión de la plataforma,
 * comprueba que la cuenta está ligada y resuelve la credencial por el mismo camino que las lecturas. Si falta la
 * conexión, la cuenta o la credencial, la escritura no llega a la red y el servicio la cierra como `fallida`.
 */
export function registroDeEscrituras(deps: WriteRuntimeDeps): RegistroEscrituras {
  const data = (workspaceId: string) => deps.getData(workspaceId);
  const logger = deps.logger;

  const conexionDe = async (workspaceId: string, siteId: string, fuente: string) => {
    const conexiones = await data(workspaceId).connections.list(siteId);
    const conexion = conexiones.find((c) => c.source === fuente && c.status === "active");
    if (!conexion) throw new NotFoundError(`No hay una conexión activa de ${fuente} en esta web.`);
    return conexion;
  };

  const cerrojo = (modulo: ModuleName) => (scope: { workspaceId: string; siteId?: string }) => (scope.siteId ? data(scope.workspaceId).modules.isActive(modulo, scope.siteId) : Promise.resolve(false));

  const anuncios = createAdsAuth({ db: deps.db, getData: deps.getData, transport: deps.transport, ...(logger ? { logger } : {}) });
  const config = googleConfigFromEnv();
  const tokens = config ? createGoogleTokenManager({ db: deps.db, getData: deps.getData, config, transport: deps.transport, module: "analiticas", ...(logger ? { logger } : {}) }) : undefined;

  const contextoAds = async (workspaceId: string, siteId: string, plataforma: "google_ads" | "meta_ads") => {
    const conexion = await conexionDe(workspaceId, siteId, plataforma);
    const contexto = await loadAdsContext(deps.getData, plataforma, { workspaceId, siteId, connectionId: conexion.id });
    return { ...contexto, connectionId: conexion.id };
  };

  const googleAds = accionesGoogleAds({
    contexto: async (workspaceId, siteId): Promise<ContextoGoogleAds> => {
      const contexto = await contextoAds(workspaceId, siteId, "google_ads");
      return {
        customerId: contexto.externalId,
        providerAccountId: contexto.providerAccountId,
        adAccountId: contexto.account.id,
        connectionId: contexto.connectionId,
        ...(contexto.account.loginCustomerId ? { loginCustomerId: contexto.account.loginCustomerId } : {}),
      };
    },
    credenciales: (workspaceId, contexto) => anuncios.resolve(workspaceId, "google_ads", contexto.providerAccountId, { loginCustomerId: contexto.loginCustomerId }),
    transport: deps.transport,
    isActive: cerrojo("campanas"),
  });

  const meta = accionesMeta({
    contexto: async (workspaceId, siteId): Promise<ContextoMeta> => {
      const contexto = await contextoAds(workspaceId, siteId, "meta_ads");
      return { adAccountId: contexto.account.id, providerAccountId: contexto.providerAccountId, connectionId: contexto.connectionId };
    },
    credenciales: (workspaceId, contexto) => anuncios.resolve(workspaceId, "meta_ads", contexto.providerAccountId),
    transport: deps.transport,
    isActive: cerrojo("campanas"),
  });

  const gtm = accionesGtm({
    contexto: async (workspaceId, siteId): Promise<ContextoGtm> => {
      const conexion = await conexionDe(workspaceId, siteId, "gtm");
      if (!conexion.resourceId || !CONTENEDOR_GTM.test(conexion.resourceId) || !conexion.providerAccountId) {
        throw new NotFoundError("La conexión de Tag Manager no tiene un contenedor válido.");
      }
      return { contenedor: conexion.resourceId, providerAccountId: conexion.providerAccountId, connectionId: conexion.id };
    },
    autorizacion: async (contexto, workspaceId) => {
      if (!tokens) throw new NotFoundError("Google no está configurado en este servidor: no se puede publicar en Tag Manager.");
      return tokens.getAuthorization(workspaceId, contexto.providerAccountId);
    },
    transport: deps.transport,
    isActive: cerrojo("analiticas"),
  });

  return { ...googleAds, ...meta, ...gtm };
}
