/**
 * Encaje de la URL de una página rastreada con la propiedad de Search Console conectada. Search Console informa de la
 * URL canónica con o sin barra final y con o sin `www`, y una propiedad de dominio abarca cualquier esquema y
 * subdominio; una de prefijo, solo su ruta. La lectura se acota con una expresión RE2 que cubre esas variantes.
 */
export type PatronPaginaGsc = { estado: "ok"; regex: string } | { estado: "fuera-de-propiedad" } | { estado: "url-invalida" };

const escaparRe2 = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sinWww = (host: string) => host.toLowerCase().replace(/^www\./, "");

function analizar(valor: string): URL | null {
  try {
    const u = new URL(valor);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

function decodificar(ruta: string): string {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return ruta;
  }
}

export function patronPaginaGsc(urlPagina: string, propiedad: string): PatronPaginaGsc {
  const url = analizar(urlPagina);
  if (!url) return { estado: "url-invalida" };
  const host = sinWww(url.hostname);
  if (propiedad.startsWith("sc-domain:")) {
    const dominio = sinWww(propiedad.slice("sc-domain:".length));
    if (host !== dominio && !host.endsWith(`.${dominio}`)) return { estado: "fuera-de-propiedad" };
  } else {
    const prefijo = analizar(propiedad);
    if (!prefijo || sinWww(prefijo.hostname) !== host) return { estado: "fuera-de-propiedad" };
    const base = prefijo.pathname.endsWith("/") ? prefijo.pathname : `${prefijo.pathname}/`;
    if (!`${url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`}`.startsWith(base)) return { estado: "fuera-de-propiedad" };
  }
  // Search Console informa la ruta a veces codificada y a veces con los caracteres Unicode: se aceptan las dos formas.
  const ruta = url.pathname.replace(/\/+$/, "");
  const decodificada = decodificar(ruta);
  const rutas = decodificada === ruta ? escaparRe2(ruta) : `(${escaparRe2(ruta)}|${escaparRe2(decodificada)})`;
  return { estado: "ok", regex: `^https?://(www\\.)?${escaparRe2(host)}${rutas}/?${escaparRe2(url.search)}$` };
}
