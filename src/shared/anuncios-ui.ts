import type { AdPlatform } from "./campaigns";

/** Contrato de interfaz de las conexiones de plataformas de anuncios. Nunca lleva credenciales. */

export const PROVEEDOR_DE_PLATAFORMA: Record<AdPlatform, "google" | "meta" | "tiktok"> = { google_ads: "google", meta_ads: "meta", tiktok_ads: "tiktok" };

export interface ProveedorAnunciosUi {
  id: string;
  platform: AdPlatform;
  label: string;
  email: string | null;
  status: string;
  tokenExpiresAt: string | null;
  /** Calculado en el servidor: el token caduca dentro de la ventana de aviso o ya ha caducado. */
  tokenPorCaducar: boolean;
}

export interface CuentaAnunciosUi {
  id: string;
  platform: AdPlatform;
  providerAccountId: string;
  externalId: string;
  currency: string;
  timeZone: string;
  status: string;
  /** Ligada a esta web; si no, está libre para ligarla. */
  ligadaAEstaWeb: boolean;
  datosExternos: { displayName: string | null };
}

export interface AnunciosWebUi {
  web: { id: string; name: string; domain: string };
  moduloActivo: boolean;
  puedeGestionar: boolean;
  configurado: Record<AdPlatform, boolean>;
  proveedores: ProveedorAnunciosUi[];
  cuentas: CuentaAnunciosUi[];
  avisoModoPruebaGoogle: string;
}

/** Resultados que vuelven en la URL tras autorizar en Google o TikTok. */
export const RESULTADOS_ADS_GOOGLE = ["ads_conectada", "ads_sin_permiso", "ads_no_configurado", "error", "modulo_apagado", "no_configurado", "denegada"] as const;
export const RESULTADOS_ADS_TIKTOK = ["conectada", "denegada", "no_configurado", "modulo_apagado", "sin_anunciantes", "token_rechazado", "error"] as const;

export const AVISO_RESULTADO_GOOGLE_ADS: Record<(typeof RESULTADOS_ADS_GOOGLE)[number], { nivel: "info" | "aviso" | "error"; texto: string }> = {
  ads_conectada: { nivel: "info", texto: "Google Ads conectado. Busca ahora las cuentas de anuncios y liga una a esta web." },
  ads_sin_permiso: { nivel: "aviso", texto: "Google no ha concedido el permiso de Google Ads. Vuelve a conectar y acepta todos los permisos." },
  ads_no_configurado: { nivel: "error", texto: "Google Ads está desactivado en este servidor: falta el token de desarrollador." },
  error: { nivel: "error", texto: "Google no ha completado la conexión. Inténtalo de nuevo." },
  modulo_apagado: { nivel: "aviso", texto: "El módulo de campañas está apagado para esta web o este espacio." },
  no_configurado: { nivel: "error", texto: "La conexión con Google no está configurada en este servidor." },
  denegada: { nivel: "aviso", texto: "Has cancelado el acceso a Google. No se ha guardado nada." },
};

export const AVISO_RESULTADO_TIKTOK: Record<(typeof RESULTADOS_ADS_TIKTOK)[number], { nivel: "info" | "aviso" | "error"; texto: string }> = {
  conectada: { nivel: "info", texto: "TikTok Ads conectado. Busca ahora las cuentas de anuncios y liga una a esta web." },
  denegada: { nivel: "aviso", texto: "No se concedió el acceso a TikTok Ads. No se ha guardado nada." },
  no_configurado: { nivel: "error", texto: "TikTok Ads está desactivado en este servidor: faltan las credenciales de la aplicación." },
  modulo_apagado: { nivel: "aviso", texto: "El módulo de campañas está apagado para esta web o este espacio." },
  sin_anunciantes: { nivel: "aviso", texto: "TikTok no ha concedido ningún anunciante. Vuelve a autorizar eligiendo al menos una cuenta." },
  token_rechazado: { nivel: "error", texto: "TikTok rechazó el código de autorización. Vuelve a conectar." },
  error: { nivel: "error", texto: "No se pudo completar la conexión con TikTok. Inténtalo de nuevo." },
};
