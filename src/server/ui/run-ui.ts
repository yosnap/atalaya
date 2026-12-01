import { getLogger } from "../logger";
import type { ResultadoUi } from "../../shared/ui-contract";
import { mapUiError } from "./ui-errors";

/**
 * Ejecuta una operación de la interfaz dentro del manejo de errores: todo fallo se registra con su
 * contexto (acción y entrada sin secretos) y vuelve como `ResultadoUi`, nunca como un 500 genérico.
 */
export async function runUi<T>(
  accion: string,
  contexto: Record<string, unknown>,
  operacion: () => Promise<T>,
): Promise<ResultadoUi<T>> {
  try {
    return { ok: true, data: await operacion() };
  } catch (error) {
    const { error: errorUi, nivel } = mapUiError(error);
    getLogger()[nivel](
      {
        evento: "ui.error",
        accion,
        codigo: errorUi.code,
        ...contexto,
        // El logger depura los errores de base de datos (consulta, parámetros y mensaje con valores).
        err: error instanceof Error ? error : { tipo: typeof error },
      },
      `Fallo en la acción de interfaz ${accion}`,
    );
    return { ok: false, error: errorUi };
  }
}
