import { toast } from "sonner";
import { AppError, esSesionCaducada } from "@/lib/app-error";

export interface ErrorDeFormulario {
  campos: Record<string, string[]>;
  general: string | undefined;
}

/** Traduce un fallo de una acción a mensajes junto al campo o un aviso general; la sesión caducada la atiende el punto único. */
export function aErrorDeFormulario(error: unknown, porDefecto: string): ErrorDeFormulario | undefined {
  if (esSesionCaducada(error)) return undefined;
  if (error instanceof AppError && Object.keys(error.fields).length > 0) return { campos: error.fields, general: undefined };
  const mensaje = error instanceof AppError ? error.message : porDefecto;
  toast.error(mensaje);
  return { campos: {}, general: mensaje };
}
