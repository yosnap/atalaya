import type { Logger } from "pino";
import type { ConnectorTransport } from "../connectors/connector";
import type { SourceReader } from "../connectors/source-reader";
import type { Database, WorkspaceData } from "../db";
import { getEnv } from "../env";
import { googleConfigFromEnv } from "../oauth/google-config";
import { createGoogleTokenManager } from "../oauth/google-tokens";
import { createAdsAuth } from "../connectors/ads/account-auth";
import { createClarityReader } from "./clarity/reader";
import { createCloudflareReader } from "./cloudflare/reader";
import { createGa4Reader } from "./ga4/reader";
import { createGoogleAdsReader } from "./google-ads/reader";
import { createMetaReader } from "./meta/reader";
import { createTikTokReader } from "./tiktok/reader";
import { createGtmAuditor } from "./gtm/reader";
import type { JobContext } from "../worker/jobs";
import { createSearchConsoleReader } from "./search-console/reader";

/**
 * Lectores reales del trabajador. Los de Google necesitan el cliente OAuth de lectura: sin él no se
 * registran y la fuente queda sin lector (el motor lo anota como `sin_lector`).
 */
export function buildDefaultReaders(deps: { db: Database; getData: (workspaceId: string) => WorkspaceData; transport: ConnectorTransport; logger: Logger }): Map<string, SourceReader<never>> {
  const lectores = new Map<string, SourceReader<never>>();
  // Cloudflare y Clarity llevan su token en cada conexión: no depende del cliente OAuth de Google.
  lectores.set("cloudflare", createCloudflareReader({ db: deps.db, getData: deps.getData, transport: deps.transport }));
  lectores.set("clarity", createClarityReader({ db: deps.db, getData: deps.getData, transport: deps.transport }));
  // Los lectores de anuncios llevan su acceso por cuenta; el de Google avisa de que falta su configuración al leer.
  const auth = createAdsAuth({ db: deps.db, getData: deps.getData, transport: deps.transport, logger: deps.logger });
  const anuncios = { db: deps.db, getData: deps.getData, transport: deps.transport, auth };
  lectores.set("google_ads", createGoogleAdsReader(anuncios));
  lectores.set("meta_ads", createMetaReader(anuncios));
  lectores.set("tiktok_ads", createTikTokReader(anuncios));
  const config = googleConfigFromEnv();
  if (config) {
    const tokens = createGoogleTokenManager({ db: deps.db, getData: deps.getData, config, transport: deps.transport, logger: deps.logger });
    lectores.set("ga4", createGa4Reader({ db: deps.db, getData: deps.getData, transport: deps.transport, tokens }));
    lectores.set("search_console", createSearchConsoleReader({ db: deps.db, getData: deps.getData, transport: deps.transport, tokens }));
  } else {
    deps.logger.warn({ evento: "trabajador.sin_google" }, "Sin cliente OAuth de lectura de Google: GA4 y Search Console no se leerán");
  }
  return lectores;
}

/** Auditor de GTM del trabajador. Necesita el mismo cliente OAuth de lectura de Google: sin él no hay auditor. */
export function buildGtmAuditor(deps: { db: Database; getData: (workspaceId: string) => WorkspaceData; transport: ConnectorTransport; logger: Logger }): ReturnType<typeof createGtmAuditor> | undefined {
  const config = googleConfigFromEnv();
  if (!config) return undefined;
  const tokens = createGoogleTokenManager({ db: deps.db, getData: deps.getData, config, transport: deps.transport, logger: deps.logger });
  return createGtmAuditor({ db: deps.db, getData: deps.getData, transport: deps.transport, tokens });
}

/**
 * Piezas del trabajador para el módulo SEO: tokens de lectura de Google (solo con cliente OAuth) y la clave de las
 * APIs públicas de Google para CrUX y PageSpeed (solo si está configurada). Lo que falta se omite con un aviso.
 */
export function buildSeoDeps(deps: { db: Database; getData: (workspaceId: string) => WorkspaceData; transport: ConnectorTransport; logger: Logger }): NonNullable<JobContext["seo"]> {
  const config = googleConfigFromEnv();
  const googleTokens = config ? createGoogleTokenManager({ db: deps.db, getData: deps.getData, config, transport: deps.transport, logger: deps.logger }) : undefined;
  const publicApiKey = getEnv().GOOGLE_PUBLIC_DATA_API_KEY;
  if (!publicApiKey) deps.logger.warn({ evento: "trabajador.sin_clave_google_publica" }, "Sin clave de las APIs públicas de Google: CrUX y PageSpeed no saldrán");
  return { googleTokens, publicApiKey };
}
