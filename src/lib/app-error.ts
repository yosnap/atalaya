import type { CodigoErrorUi, ErrorUi, ResultadoUi } from "@/shared/ui-contract";

/** Error de una acción de servidor, con su código y los mensajes por campo. */
export class AppError extends Error {
  readonly code: CodigoErrorUi;
  readonly fields: Record<string, string[]>;

  constructor(error: ErrorUi) {
    super(error.message);
    this.name = "AppError";
    this.code = error.code;
    this.fields = error.fields ?? {};
  }
}

/** Devuelve el dato de un resultado correcto o lanza `AppError` con el error del servidor. */
export function unwrap<T>(resultado: ResultadoUi<T>): T {
  if (!resultado.ok) throw new AppError(resultado.error);
  return resultado.data;
}

export const esSesionCaducada = (error: unknown): boolean => error instanceof AppError && error.code === "sesion_caducada";

/** Mensaje para mostrar de cualquier fallo, sin datos técnicos. */
export function mensajeDeError(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return "No hemos podido completar la operación. Comprueba tu conexión e inténtalo de nuevo.";
}
