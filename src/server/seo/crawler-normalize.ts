/** Longitud máxima de una URL guardada; la base lo exige también con una restricción. */
export const URL_MAX = 2048;

export type EsquemaDestino = "http" | "https" | "mailto" | "tel" | "data" | "otro";

export interface Destino {
  url: string;
  scheme: EsquemaDestino;
}

/** Quita `www.` y pasa a minúsculas: el host con el que se decide si un destino es interno. */
export function hostSinWww(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, "");
}

/**
 * Función única que normaliza el destino de un enlace o de una imagen: quita el fragmento, pasa esquema y host a minúsculas,
 * ordena los parámetros y quita la barra final salvo en la raíz. `mailto:` y `tel:` conservan solo la dirección; un Data URI
 * se reduce a su tipo (nunca se guarda el contenido). Con `base` se resuelven las rutas relativas. Un destino vacío o
 * ilegible no existe (`undefined`).
 */
export function normalizarDestino(entrada: string | null | undefined, base?: string): Destino | undefined {
  const texto = (entrada ?? "").trim();
  if (texto === "") return undefined;
  const minuscula = texto.toLowerCase();
  if (minuscula.startsWith("data:")) {
    const tipo = minuscula.slice(5).split(/[;,]/, 1)[0] ?? "";
    return { url: `data:${tipo}`.slice(0, 100), scheme: "data" };
  }
  if (minuscula.startsWith("mailto:") || minuscula.startsWith("tel:")) {
    const esquema = minuscula.startsWith("mailto:") ? "mailto" : "tel";
    const resto = (esquema === "mailto" ? texto.slice(7) : texto.slice(4)).split("?", 1)[0]!.trim().toLowerCase();
    return { url: `${esquema}:${resto}`.slice(0, URL_MAX), scheme: esquema };
  }
  let url: URL;
  try {
    url = new URL(texto, base);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { url: `${url.protocol}`, scheme: "otro" };
  url.hash = "";
  url.searchParams.sort();
  let ruta = url.pathname;
  if (ruta.length > 1) ruta = ruta.replace(/\/+$/, "") || "/";
  const consulta = url.searchParams.toString();
  return { url: `${url.protocol}//${url.host}${ruta}${consulta ? `?${consulta}` : ""}`.slice(0, URL_MAX), scheme: url.protocol === "https:" ? "https" : "http" };
}

/** ¿La canonical declarada apunta a una URL distinta de la propia? Criterio único de la auditoría y del detalle del rastreo. */
export function canonicaApuntaAOtra(url: string, canonical: string | null | undefined): boolean {
  const propia = normalizarDestino(url);
  const declarada = normalizarDestino(canonical, url);
  return !!propia && !!declarada && propia.url !== declarada.url;
}

/** `interno` si el destino está en el mismo host (sin `www.`) que la web; el resto es `externo`. */
export function alcanceDe(destino: Destino, dominioWeb: string): "interno" | "externo" {
  if (destino.scheme !== "http" && destino.scheme !== "https") return "externo";
  try {
    return hostSinWww(new URL(destino.url).host) === hostSinWww(dominioWeb) ? "interno" : "externo";
  } catch {
    return "externo";
  }
}

/** Recorta un texto que viene de fuera: sin saltos de línea ni espacios repetidos y con tope de longitud. */
export function acotarTexto(valor: string | null | undefined, max: number): string | null {
  if (valor === null || valor === undefined) return null;
  const limpio = valor.replace(/\s+/g, " ").trim();
  return limpio === "" ? null : limpio.slice(0, max);
}
