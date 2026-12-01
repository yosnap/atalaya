import { ApiDisabledError, errorFromStatus } from "../../connectors/source-reader";

/** Motivos con los que Google indica que la API no está activada en el proyecto de Cloud. */
const MOTIVOS_API_DESACTIVADA = new Set(["SERVICE_DISABLED", "accessNotConfigured"]);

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
  return errorFromStatus(status);
}
