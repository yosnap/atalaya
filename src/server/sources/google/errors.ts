import { ApiDisabledError, QuotaExceededError, errorFromStatus } from "../../connectors/source-reader";

/** Motivos con los que Google indica que la API no está activada en el proyecto de Cloud. */
const MOTIVOS_API_DESACTIVADA = new Set(["SERVICE_DISABLED", "accessNotConfigured"]);

/** Motivos de un 403 que son un límite de peticiones o de cuota, no una credencial caducada. */
const MOTIVOS_LIMITE = new Set(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "dailyLimitExceeded", "RATE_LIMIT_EXCEEDED", "RESOURCE_EXHAUSTED"]);

function motivos(cuerpo: string): string[] {
  try {
    const error = (JSON.parse(cuerpo) as { error?: { details?: { reason?: unknown }[]; errors?: { reason?: unknown }[] } }).error;
    return [...(error?.details ?? []), ...(error?.errors ?? [])].map((d) => d.reason).filter((r): r is string => typeof r === "string");
  } catch {
    return [];
  }
}

/**
 * Traduce un estado HTTP de Google en un error tipado. Un 403 con motivo `SERVICE_DISABLED` o
 * `accessNotConfigured` es una API desactivada (se arregla en Google Cloud), no una autorización caducada.
 * Nunca copia el cuerpo al error.
 */
export function errorFromGoogleResponse(status: number, cuerpo: string): Error | undefined {
  if (status === 403 && motivos(cuerpo).some((m) => MOTIVOS_API_DESACTIVADA.has(m))) {
    return new ApiDisabledError("La API de Google no está activada en el proyecto de Google Cloud. Actívala y vuelve a leer.", status);
  }
  if (status === 403 && motivos(cuerpo).some((m) => MOTIVOS_LIMITE.has(m))) {
    return new QuotaExceededError("Cuota o límite de peticiones de Google agotado.", status);
  }
  return errorFromStatus(status);
}
