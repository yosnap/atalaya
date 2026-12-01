import type { ZodError } from "zod";

/** Mensajes de un error de Zod agrupados por el primer tramo de la ruta (el campo del formulario). */
export function camposDeZod(error: ZodError): Record<string, string[]> {
  const campos: Record<string, string[]> = {};
  for (const incidencia of error.issues) {
    const campo = String(incidencia.path[0] ?? "");
    campos[campo] = [...(campos[campo] ?? []), incidencia.message];
  }
  return campos;
}
