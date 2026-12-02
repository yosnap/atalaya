import type { ModuleName } from "../db";
import type { MetricRowInput } from "../db/repositories/metrics";
import { ResponseTooLargeError } from "./connector";

export { ResponseTooLargeError };

/** Errores tipados de un lector. Nunca llevan la respuesta cruda ni cabeceras: solo un código y el estado HTTP. */
abstract class SourceError extends Error {
  abstract readonly code: string;
  constructor(mensaje: string, readonly status?: number) {
    super(mensaje);
    this.name = new.target.name;
  }
}

/** La credencial caducó o fue revocada: hay que reconectar. */
export class AuthExpiredError extends SourceError {
  readonly code = "auth_expirada";
}
/** Cuota o límite de peticiones agotado: reintentar más tarde. */
export class QuotaExceededError extends SourceError {
  readonly code = "cuota_agotada";
}
/** La credencial es válida pero no tiene permiso para el recurso (p. ej. token de desarrollador sin aprobar): no se reintenta. */
export class PermissionDeniedError extends SourceError {
  readonly code = "permiso_denegado";
}
/** La plataforma rechazó la petición por su contenido: repetirla igual no lo arregla. */
export class RequestRejectedError extends SourceError {
  readonly code = "peticion_rechazada";
}
/** Fallo pasajero (red, 5xx, tiempo): reintentable. */
export class TransientError extends SourceError {
  readonly code = "transitorio";
}
/** El informe tiene más páginas de las que se leen: nunca se guarda un día con datos parciales. Reintentable. */
export class IncompleteReportError extends SourceError {
  readonly code = "informe_incompleto";
}
/** El recurso (propiedad, sitio, zona) ya no existe o no es accesible. */
export class NotFoundError extends SourceError {
  readonly code = "no_encontrado";
}

/** La API de la plataforma está desactivada en el proyecto de Google Cloud: no es una credencial caducada y no se reintenta. */
export class ApiDisabledError extends SourceError {
  readonly code = "api_desactivada";
}
/** Presupuesto diario de peticiones de la fuente agotado (Clarity): repetir hoy no lo arregla, así que no se reintenta. */
export class DailyBudgetExhaustedError extends SourceError {
  readonly code = "presupuesto_agotado";
}
/** La base de día de la fuente cambió (p. ej. zona horaria de GA4): no se mezclan días de bases distintas. */
export class DayBasisChangedError extends SourceError {
  readonly code = "zona_horaria_cambiada";
}

export interface SourceScope<TCursor = never> {
  workspaceId: string;
  siteId: string;
  connectionId: string;
  cursor?: TCursor;
}

/** Lector de una fuente: devuelve las filas de un día (`AAAA-MM-DD`) sin tocar la base de datos. */
export interface SourceReader<TCursor = never> {
  readonly source: string;
  readonly module: ModuleName;
  /** Otros módulos que también justifican la lectura (fuente compartida): los datos se siguen guardando con `module`. */
  readonly sharedWith?: readonly ModuleName[];
  readDay(scope: SourceScope<TCursor>, day: string): Promise<MetricRowInput[]>;
}

/** Traduce un estado HTTP no correcto en un error tipado sin copiar nada de la respuesta. */
export function errorFromStatus(status: number): Error | undefined {
  if (status >= 200 && status < 300) return undefined;
  if (status === 401) return new AuthExpiredError("La credencial ha caducado o fue revocada.", status);
  if (status === 403) return new AuthExpiredError("La credencial no tiene permiso para este recurso.", status);
  if (status === 404) return new NotFoundError("El recurso no existe.", status);
  if (status === 429) return new QuotaExceededError("Cuota o límite de peticiones agotado.", status);
  if (status === 408 || status >= 500) return new TransientError("Fallo pasajero de la plataforma.", status);
  return new TransientError(`Respuesta inesperada (${status}).`, status);
}
