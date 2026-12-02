/** Permiso de solo lectura que debe tener el token de usuario del sistema de Meta. */
export const META_REQUIRED_SCOPE = "ads_read";
/** Tipo que devuelve `debug_token` para un token de usuario del sistema del Business Manager. */
export const META_SYSTEM_USER_TYPE = "SYSTEM_USER";

/** Resultado de conectar o validar un token de Meta, para mostrarlo en la pantalla. */
export type MetaResult =
  | "conectada"
  | "no_configurado"
  | "modulo_apagado"
  | "token_invalido"
  | "token_caducado"
  | "no_es_usuario_del_sistema"
  | "sin_ads_read"
  | "app_distinta"
  | "error";

export const META_RESULT_MESSAGES: Record<MetaResult, string> = {
  conectada: "Meta Ads conectado.",
  no_configurado: "Meta Ads está desactivado: faltan META_APP_ID y META_APP_SECRET.",
  modulo_apagado: "El módulo de campañas está apagado.",
  token_invalido: "Meta no reconoce el token. Genera uno nuevo para el usuario del sistema.",
  token_caducado: "El token de Meta ha caducado o ha sido revocado. Genera uno nuevo.",
  no_es_usuario_del_sistema: "El token no es de un usuario del sistema del Business Manager (un token personal caduca y no sirve).",
  sin_ads_read: "El token no tiene el permiso ads_read.",
  app_distinta: "El token pertenece a otra aplicación de Meta distinta de la configurada.",
  error: "No se pudo validar el token con Meta. Inténtalo de nuevo.",
};
