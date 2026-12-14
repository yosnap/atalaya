import { randomUUID } from "node:crypto";
import { evaluarIndexabilidad } from "../../shared/indexabilidad";
import { acotarTexto, alcanceDe, canonicaApuntaAOtra, normalizarDestino } from "./crawler-normalize";
import { parseEnlaceRastreo, parsePaginaRastreo, parseRecursoRastreo, type PaginaRastreo } from "./crawler-parse";

/** Topes por auditoría. Al pasarlos se trunca en un orden determinista (página de origen y posición) y se marca. */
export const TOPES_RASTREADOR = { destinos: 50_000, imagenes: 5_000, apariciones: 300_000, anchor: 300, alt: 300, titulo: 500, descripcion: 1000, h1: 300 } as const;

interface Ids {
  workspaceId: string;
  siteId: string;
  auditId: string;
}

export interface FilaPagina extends Ids {
  id: string;
  position: number;
  url: string;
  finalUrl: string | null;
  statusCode: number | null;
  resourceType: string | null;
  responseMs: number | null;
  sizeBytes: number | null;
  words: number | null;
  clickDepth: number | null;
  title: string | null;
  titleLength: number | null;
  description: string | null;
  descriptionLength: number | null;
  h1Count: number;
  h1Text: string | null;
  h2Count: number;
  canonicalState: "ninguna" | "propia" | "otra";
  canonicalUrl: string | null;
  hasSchema: boolean;
  ogComplete: boolean;
  twitterComplete: boolean;
  internalLinksOut: number;
  externalLinksOut: number;
  inboundLinks: number;
  checks: string[];
  /** Páginas de la auditoría con el mismo valor (0 si la página no lo tiene) y si alguna imagen suya va sin alt. */
  dupTitle: number;
  dupDescription: number;
  dupH1: number;
  dupCanonical: number;
  sinAlt: boolean;
  /** `null` = desconocido. Con `false`, el motivo por el que no se puede indexar. */
  indexable: boolean | null;
  nonIndexableReason: string | null;
}
export interface FilaEnlace extends Ids {
  id: string;
  url: string;
  kind: string;
  scope: "interno" | "externo";
  scheme: string;
  uses: number;
  dofollow: boolean;
  nofollowUses: number;
  emptyAnchorUses: number;
  isBroken: boolean;
  statusCode: number | null;
}
export interface FilaOrigenEnlace extends Ids {
  linkId: string;
  position: number;
  pageUrl: string;
  anchor: string | null;
  nofollow: boolean;
}
export interface FilaImagen extends Ids {
  id: string;
  url: string;
  scope: "interno" | "externo";
  format: string | null;
  uses: number;
  sizeBytes: number | null;
  statusCode: number | null;
  isBroken: boolean;
  missingAltUses: number;
  width: number | null;
  height: number | null;
}
export interface FilaOrigenImagen extends Ids {
  imageId: string;
  position: number;
  pageUrl: string;
  alt: string | null;
}
export interface FilaConteo {
  checkCode: string;
  count: number;
}

export interface DetalleRastreo {
  paginas: FilaPagina[];
  enlaces: FilaEnlace[];
  origenesEnlace: FilaOrigenEnlace[];
  imagenes: FilaImagen[];
  origenesImagen: FilaOrigenImagen[];
  conteos: FilaConteo[];
  /** Hubo más destinos de enlace que el tope. */
  enlacesTruncados: boolean;
  imagenesTruncadas: boolean;
  /** Hubo más apariciones (enlace x página) que el tope. */
  aparicionesTruncadas: boolean;
}

const enteroONulo = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : null);

const formatoDe = (url: string): string | null => {
  try {
    const ruta = new URL(url).pathname;
    const punto = ruta.lastIndexOf(".");
    return punto >= 0 && punto > ruta.lastIndexOf("/") ? ruta.slice(punto + 1).toLowerCase().slice(0, 8) : null;
  } catch {
    return null;
  }
};

function filaPagina(ids: Ids, pagina: PaginaRastreo, position: number): FilaPagina | undefined {
  const propia = normalizarDestino(pagina.url);
  if (!propia) return undefined;
  const meta = pagina.meta ?? undefined;
  const titulo = acotarTexto(meta?.title, TOPES_RASTREADOR.titulo);
  const descripcion = acotarTexto(meta?.description, TOPES_RASTREADOR.descripcion);
  const h1 = meta?.htags?.h1 ?? [];
  const h2 = meta?.htags?.h2 ?? [];
  const canonica = normalizarDestino(meta?.canonical, pagina.url);
  const social = meta?.social_media_tags ?? {};
  const tiene = (clave: string) => typeof social[clave] === "string" && (social[clave] as string).trim() !== "";
  const checks = Object.entries(pagina.checks ?? {})
    .filter(([, v]) => v === true)
    .map(([k]) => k)
    .sort();
  const location = normalizarDestino(pagina.location, pagina.url);
  const estado = enteroONulo(pagina.status_code);
  const indexabilidad = evaluarIndexabilidad({ statusCode: estado, canonicalOtra: canonicaApuntaAOtra(pagina.url, meta?.canonical), robots: [meta?.robots, pagina.x_robots_tag].filter(Boolean).join(","), checks });
  return {
    ...ids,
    id: randomUUID(),
    position,
    url: propia.url,
    finalUrl: location && location.url !== propia.url ? location.url : null,
    statusCode: enteroONulo(pagina.status_code),
    resourceType: acotarTexto(pagina.resource_type, 40),
    responseMs: enteroONulo(pagina.page_timing?.duration_time),
    sizeBytes: enteroONulo(pagina.size),
    words: enteroONulo(meta?.content?.plain_text_word_count),
    clickDepth: enteroONulo(pagina.click_depth),
    title: titulo,
    titleLength: titulo === null ? null : titulo.length,
    description: descripcion,
    descriptionLength: descripcion === null ? null : descripcion.length,
    h1Count: h1.length,
    h1Text: acotarTexto(h1[0], TOPES_RASTREADOR.h1),
    h2Count: h2.length,
    canonicalState: !canonica ? "ninguna" : canonica.url === propia.url ? "propia" : "otra",
    canonicalUrl: canonica ? canonica.url : null,
    hasSchema: pagina.checks?.has_micromarkup === true,
    ogComplete: tiene("og:title") && tiene("og:description") && tiene("og:image"),
    twitterComplete: tiene("twitter:card") && tiene("twitter:title"),
    internalLinksOut: enteroONulo(meta?.internal_links_count) ?? 0,
    externalLinksOut: enteroONulo(meta?.external_links_count) ?? 0,
    inboundLinks: enteroONulo(meta?.inbound_links_count) ?? 0,
    checks,
    dupTitle: 0,
    dupDescription: 0,
    dupH1: 0,
    dupCanonical: 0,
    sinAlt: false,
    indexable: indexabilidad.indexable,
    nonIndexableReason: indexabilidad.motivo,
  };
}

/**
 * Convierte la lectura cruda del rastreo en filas listas para guardar. Función pura: valida todo lo que viene de fuera, unifica los
 * destinos con `normalizarDestino` (un destino tiene un problema si alguna de sus apariciones lo tiene) y aplica los topes con un
 * orden estable. Las imágenes salen de los recursos (tamaño y estado) cruzados por URL con los enlaces de tipo imagen (alt y páginas).
 */
export function construirDetalle(entrada: { ids: Ids; dominio: string; paginas: unknown[]; enlaces: unknown[]; recursos: unknown[] }): DetalleRastreo {
  const { ids, dominio } = entrada;
  const paginas: FilaPagina[] = [];
  const conteoPorRegla = new Map<string, number>();
  const urlsVistas = new Set<string>();
  for (const bruto of entrada.paginas) {
    const parseada = parsePaginaRastreo(bruto);
    // Solo las páginas HTML: las imágenes y demás recursos entran por su propio endpoint.
    if (parseada?.resource_type != null && parseada.resource_type !== "html") continue;
    const fila = parseada ? filaPagina(ids, parseada, paginas.length) : undefined;
    // Dos URL que normalizan igual son la misma página: se queda la primera.
    if (!fila || urlsVistas.has(fila.url)) continue;
    urlsVistas.add(fila.url);
    paginas.push(fila);
    for (const c of fila.checks) conteoPorRegla.set(c, (conteoPorRegla.get(c) ?? 0) + 1);
  }

  interface Aparicion {
    origen: string;
    orden: number;
    anchor: string | null;
    nofollow: boolean;
    alt: string | null;
  }
  interface Destino {
    url: string;
    scheme: string;
    kind: string;
    codigo: number | null;
    roto: boolean;
    apariciones: Aparicion[];
  }
  const enlaces = new Map<string, Destino>();
  const imagenesEnlazadas = new Map<string, Destino>();
  entrada.enlaces.forEach((bruto, orden) => {
    const e = parseEnlaceRastreo(bruto);
    if (!e) return;
    const desde = normalizarDestino(e.page_from ?? e.link_from);
    const hacia = normalizarDestino(e.page_to ?? e.link_to, e.page_from ?? e.link_from ?? undefined);
    if (!desde || !hacia) return;
    const esImagen = e.type === "image";
    const mapa = esImagen ? imagenesEnlazadas : enlaces;
    let d = mapa.get(hacia.url);
    if (!d) {
      d = { url: hacia.url, scheme: hacia.scheme, kind: esImagen ? "imagen" : (acotarTexto(e.type, 30) ?? "enlace"), codigo: null, roto: false, apariciones: [] };
      mapa.set(hacia.url, d);
    }
    d.roto ||= e.is_broken === true;
    d.codigo = enteroONulo(e.page_to_status_code) ?? d.codigo;
    const atributos = e.link_attribute ?? [];
    d.apariciones.push({
      origen: desde.url,
      orden,
      anchor: acotarTexto(e.text, TOPES_RASTREADOR.anchor),
      nofollow: e.dofollow === false || atributos.some((a) => a === "nofollow" || a === "sponsored" || a === "ugc"),
      alt: acotarTexto(e.image_alt, TOPES_RASTREADOR.alt),
    });
  });

  let restantes: number = TOPES_RASTREADOR.apariciones;
  let aparicionesTruncadas = false;
  const ordenarApariciones = (d: Destino) => d.apariciones.sort((a, b) => (a.origen < b.origen ? -1 : a.origen > b.origen ? 1 : a.orden - b.orden));

  const destinosEnlace = [...enlaces.values()].sort((a, b) => (a.url < b.url ? -1 : 1));
  const enlacesTruncados = destinosEnlace.length > TOPES_RASTREADOR.destinos;
  const filasEnlace: FilaEnlace[] = [];
  const origenesEnlace: FilaOrigenEnlace[] = [];
  for (const d of destinosEnlace.slice(0, TOPES_RASTREADOR.destinos)) {
    ordenarApariciones(d);
    const id = randomUUID();
    const usadas = d.apariciones.slice(0, Math.max(0, restantes));
    if (usadas.length < d.apariciones.length) aparicionesTruncadas = true;
    restantes -= usadas.length;
    const sinTexto = d.apariciones.filter((a) => a.anchor === null).length;
    const nofollow = d.apariciones.filter((a) => a.nofollow).length;
    filasEnlace.push({
      ...ids,
      id,
      url: d.url,
      kind: d.kind,
      scope: alcanceDe({ url: d.url, scheme: d.scheme as never }, dominio),
      scheme: d.scheme,
      uses: d.apariciones.length,
      dofollow: nofollow < d.apariciones.length,
      nofollowUses: nofollow,
      emptyAnchorUses: sinTexto,
      isBroken: d.roto,
      statusCode: d.codigo,
    });
    usadas.forEach((a, i) => origenesEnlace.push({ ...ids, linkId: id, position: i, pageUrl: a.origen, anchor: a.anchor, nofollow: a.nofollow }));
  }

  const recursos = new Map<string, { codigo: number | null; size: number | null; width: number | null; height: number | null }>();
  for (const bruto of entrada.recursos) {
    const r = parseRecursoRastreo(bruto);
    if (!r || (r.resource_type != null && r.resource_type !== "image")) continue;
    const destino = normalizarDestino(r.url);
    if (!destino || destino.scheme === "data") continue;
    recursos.set(destino.url, { codigo: enteroONulo(r.status_code), size: enteroONulo(r.size), width: enteroONulo(r.meta?.original_width), height: enteroONulo(r.meta?.original_height) });
  }
  const urlsImagen = new Set<string>(imagenesEnlazadas.keys());
  for (const [u, rec] of recursos) if (rec.size !== null || rec.codigo !== null) urlsImagen.add(u);
  const destinosImagen = [...urlsImagen].sort();
  const imagenesTruncadas = destinosImagen.length > TOPES_RASTREADOR.imagenes;
  const filasImagen: FilaImagen[] = [];
  const origenesImagen: FilaOrigenImagen[] = [];
  for (const url of destinosImagen.slice(0, TOPES_RASTREADOR.imagenes)) {
    const enlazada = imagenesEnlazadas.get(url);
    const rec = recursos.get(url);
    const apariciones = enlazada ? ordenarApariciones(enlazada) : [];
    const id = randomUUID();
    const usadas = apariciones.slice(0, Math.max(0, restantes));
    if (usadas.length < apariciones.length) aparicionesTruncadas = true;
    restantes -= usadas.length;
    const codigo = rec?.codigo ?? enlazada?.codigo ?? null;
    filasImagen.push({
      ...ids,
      id,
      url,
      scope: alcanceDe({ url, scheme: url.startsWith("https") ? "https" : "http" }, dominio),
      format: formatoDe(url),
      uses: Math.max(1, apariciones.length),
      sizeBytes: rec?.size ?? null,
      statusCode: codigo,
      isBroken: (enlazada?.roto ?? false) || (codigo !== null && codigo >= 400),
      missingAltUses: apariciones.filter((a) => a.alt === null).length,
      width: rec?.width ?? null,
      height: rec?.height ?? null,
    });
    usadas.forEach((a, i) => origenesImagen.push({ ...ids, imageId: id, position: i, pageUrl: a.origen, alt: a.alt }));
  }

  // Duplicados y marca de imágenes sin alt: se calculan una vez aquí para que la lectura no tenga que agrupar 50.000 filas por clic.
  const repetidos = (valor: (p: FilaPagina) => string | null) => {
    const n = new Map<string, number>();
    for (const p of paginas) {
      const v = valor(p);
      if (v) n.set(v, (n.get(v) ?? 0) + 1);
    }
    return (p: FilaPagina) => {
      const v = valor(p);
      return v ? (n.get(v) ?? 0) : 0;
    };
  };
  const dupTitulo = repetidos((p) => p.title);
  const dupDescripcion = repetidos((p) => p.description);
  const dupH1 = repetidos((p) => p.h1Text);
  const dupCanonica = repetidos((p) => p.canonicalUrl);
  const paginasSinAlt = new Set<string>();
  for (const d of imagenesEnlazadas.values()) for (const a of d.apariciones) if (a.alt === null) paginasSinAlt.add(a.origen);
  for (const p of paginas) {
    p.dupTitle = dupTitulo(p);
    p.dupDescription = dupDescripcion(p);
    p.dupH1 = dupH1(p);
    p.dupCanonical = dupCanonica(p);
    p.sinAlt = paginasSinAlt.has(p.url);
  }

  const conteos = [...conteoPorRegla.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([checkCode, count]) => ({ checkCode, count }));
  return { paginas, enlaces: filasEnlace, origenesEnlace, imagenes: filasImagen, origenesImagen, conteos, enlacesTruncados, imagenesTruncadas, aparicionesTruncadas };
}
