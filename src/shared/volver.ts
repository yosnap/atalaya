/** Destino por defecto cuando no hay una ruta de retorno válida. */
export const DESTINO_POR_DEFECTO = "/";

/**
 * Valida el parámetro `volver`: solo se aceptan rutas internas de la propia aplicación.
 * Rechaza URLs absolutas, rutas relativas al protocolo (`//host`), barras invertidas, caracteres
 * de control y cualquier ruta que resuelva fuera del origen. Devuelve `undefined` si no es válida.
 */
export function normalizarVolver(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const ruta = valor.trim();
  if (ruta === "" || ruta.length > 512) return undefined;
  if (!ruta.startsWith("/") || ruta.startsWith("//")) return undefined;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(ruta)) return undefined;
  // Barra invertida codificada: algunos intermediarios la decodifican y la tratan como separador.
  if (/%5c/i.test(ruta)) return undefined;

  try {
    const base = new URL("https://atalaya.invalid");
    const resuelta = new URL(ruta, base);
    if (resuelta.origin !== base.origin) return undefined;
    const interna = `${resuelta.pathname}${resuelta.search}${resuelta.hash}`;
    // Evita volver a la propia pantalla de acceso y crear un bucle.
    if (resuelta.pathname === "/acceder") return undefined;
    // Pantallas retiradas (favoritos, retornos ya emitidos, OAuth en curso): se normalizan a la portada.
    if (/^\/(webs|inicio)\/?$/.test(resuelta.pathname)) return "/";
    // Los segmentos `.` y `..` se colapsan al resolver y pueden dejar `//host` al principio.
    if (!interna.startsWith("/") || interna.startsWith("//") || interna.includes("\\")) return undefined;
    return interna;
  } catch {
    return undefined;
  }
}

/** Ruta de retorno válida o el destino por defecto. */
export function destinoDeVolver(valor: unknown): string {
  return normalizarVolver(valor) ?? DESTINO_POR_DEFECTO;
}
