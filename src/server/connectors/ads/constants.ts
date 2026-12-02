/**
 * Versiones y constantes de las plataformas de anuncios. Cada versión vive en una sola constante para
 * migrar de golpe cuando la plataforma retire la suya (ver `docs/campanas-apis.md`).
 */
export const GOOGLE_ADS_API_VERSION = "v26";
export const META_GRAPH_API_VERSION = "v26.0";
export const TIKTOK_API_VERSION = "v1.3";

export const GOOGLE_ADS_HOST = "googleads.googleapis.com";
export const META_GRAPH_HOST = "graph.facebook.com";
export const TIKTOK_HOST = "business-api.tiktok.com";
export const ECB_HOST = "www.ecb.europa.eu";

/** Límites de las llamadas: los informes pueden pesar más y tardar más que el resto. */
export const ADS_REPORT_TIMEOUT_MS = 30_000;
export const ADS_REPORT_MAX_BYTES = 8 * 1024 * 1024;
export const ADS_REST_TIMEOUT_MS = 15_000;
export const ADS_REST_MAX_BYTES = 1024 * 1024;

/** Códigos de límite de peticiones de Meta (cuota por caso de uso). */
export const META_QUOTA_CODES: ReadonlySet<number> = new Set([4, 17, 32, 613, 80000, 80004]);
/** Códigos de permiso de Meta: 10 y la familia 200 a 299. */
export const META_PERMISSION_CODES: ReadonlySet<number> = new Set([10]);

/** Códigos de TikTok confirmados en la tabla oficial de códigos (v1.3). */
export const TIKTOK_AUTH_CODES: ReadonlySet<number> = new Set([40102, 40104, 40105, 40106]);
export const TIKTOK_QUOTA_CODES: ReadonlySet<number> = new Set([40016, 40100, 40133]);
/** Pendiente de confirmar con una cuenta real: provisional. */
export const TIKTOK_PERMISSION_CODES: ReadonlySet<number> = new Set([40001]);
/** Pendiente de confirmar con una cuenta real: provisionales. */
export const TIKTOK_REPORT_MAX_DAYS = 30;
export const TIKTOK_REPORT_PAGE_SIZE = 200;
