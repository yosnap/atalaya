import { getLogger } from "../logger";

/**
 * Compara los parámetros brutos de una pantalla del rastreador con los que se han usado tras validar y deja un aviso
 * por cada valor que se ha corregido en silencio (filtro, orden, sentido o página), con el contexto para reproducirlo.
 * Devuelve los campos corregidos.
 */
export function registrarParametrosCorregidos(accion: string, bruto: unknown, usados: Record<string, unknown>, contexto: Record<string, unknown> = {}): string[] {
  const origen = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
  const corregidos: string[] = [];
  for (const [campo, valor] of Object.entries(usados)) {
    const recibido = origen[campo];
    if (recibido === undefined || recibido === null || recibido === "") continue;
    if (String(recibido) !== String(valor)) corregidos.push(campo);
  }
  if (corregidos.length > 0) {
    const recibidos = Object.fromEntries(corregidos.map((c) => [c, String(origen[c]).slice(0, 80)]));
    getLogger().warn({ evento: "rastreador.parametros_corregidos", accion, corregidos, recibidos, ...contexto }, "Parámetros inválidos del rastreador sustituidos por su valor por defecto");
  }
  return corregidos;
}
