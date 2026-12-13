import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../connection";
import {
  CATALOGO_RASTREADOR,
  CLAVES_ENLACES,
  CLAVES_IMAGENES,
  CLAVES_PAGINAS,
  ORDENES_PAGINAS,
  SENTIDOS,
  TAMANO_PAGINA_RASTREADOR,
  UMBRALES_RASTREADOR as U,
  type ClaveFiltroEnlace,
  type ClaveFiltroImagen,
  type ClaveFiltroPagina,
  type OrdenPaginas,
  type PantallaRastreador,
} from "../../../shared/rastreador-filtros";

/** Predicados SQL de cada filtro; el tipo exige una entrada por cada clave del catálogo. */
const ok = sql`(b.status_code between 200 and 299)`;
const PAGINAS: Record<ClaveFiltroPagina, SQL> = {
  todas: sql`true`,
  "todos-problemas": sql`false`, // se sustituye por la unión de los filtros de problema
  "exito-2xx": sql`b.status_code between 200 and 299`,
  "redirecciones-3xx": sql`b.status_code between 300 and 399`,
  "errores-cliente-4xx": sql`b.status_code between 400 and 499`,
  "errores-servidor-5xx": sql`b.status_code between 500 and 599`,
  lentas: sql`b.response_ms > ${U.lentaMs}`,
  "contenido-ligero": sql`${ok} and b.words < ${U.ligeraPalabras}`,
  profundas: sql`b.click_depth > ${U.profundaClics}`,
  "titulo-faltante": sql`${ok} and coalesce(b.title_length, 0) = 0`,
  "titulo-corto": sql`${ok} and b.title_length between 1 and ${U.tituloMin - 1}`,
  "titulo-largo": sql`${ok} and b.title_length > ${U.tituloMax}`,
  "titulo-duplicado": sql`${ok} and b.dup_title > 1`,
  "descripcion-faltante": sql`${ok} and coalesce(b.description_length, 0) = 0`,
  "descripcion-breve": sql`${ok} and b.description_length between 1 and ${U.descripcionMin - 1}`,
  "descripcion-larga": sql`${ok} and b.description_length > ${U.descripcionMax}`,
  "descripcion-duplicada": sql`${ok} and b.dup_description > 1`,
  "h1-faltante": sql`${ok} and b.h1_count = 0`,
  "h1-multiple": sql`${ok} and b.h1_count > 1`,
  "h1-duplicado": sql`${ok} and b.dup_h1 > 1`,
  "h2-faltante": sql`${ok} and b.h2_count = 0`,
  "canonical-faltante": sql`${ok} and b.canonical_state = 'ninguna'`,
  "canonical-distinta": sql`${ok} and b.canonical_state = 'otra'`,
  "canonical-duplicada": sql`${ok} and b.dup_canonical > 1`,
  "con-esquema": sql`${ok} and b.has_schema`,
  "sin-esquema": sql`${ok} and not b.has_schema`,
  "og-incompletas": sql`${ok} and not b.og_complete`,
  "twitter-incompleta": sql`${ok} and not b.twitter_complete`,
  "imagenes-sin-alt": sql`b.sin_alt`,
};

const ENLACES: Record<ClaveFiltroEnlace, SQL> = {
  todos: sql`true`,
  "todos-problemas": sql`false`,
  interno: sql`b.scope = 'interno'`,
  externo: sql`b.scope = 'externo'`,
  "exito-2xx": sql`b.status_code between 200 and 299`,
  "redirecciones-3xx": sql`b.status_code between 300 and 399`,
  "errores-cliente-4xx": sql`b.status_code between 400 and 499`,
  "errores-servidor-5xx": sql`b.status_code between 500 and 599`,
  roto: sql`b.is_broken`,
  "ancla-vacia": sql`b.empty_anchor_uses > 0`,
  "no-seguir": sql`b.nofollow_uses > 0`,
  dofollow: sql`b.uses > b.nofollow_uses`,
  "correo-telefono": sql`b.scheme in ('mailto', 'tel')`,
};

const IMAGENES: Record<ClaveFiltroImagen, SQL> = {
  todas: sql`true`,
  "todos-problemas": sql`false`,
  "falta-alt": sql`b.missing_alt_uses > 0`,
  "tiene-alt": sql`b.missing_alt_uses < b.uses`,
  "sin-dimensiones": sql`(b.width is null or b.height is null)`,
  "con-dimensiones": sql`(b.width is not null and b.height is not null)`,
  "exito-2xx": sql`b.status_code between 200 and 299`,
  "redirecciones-3xx": sql`b.status_code between 300 and 399`,
  "errores-cliente-4xx": sql`b.status_code between 400 and 499`,
  "errores-servidor-5xx": sql`b.status_code between 500 and 599`,
  roto: sql`b.is_broken`,
  externa: sql`b.scope = 'externo'`,
  svg: sql`b.format = 'svg'`,
  pesadas: sql`b.size_bytes > ${U.imagenPesadaBytes}`,
};

/** Predicados con «todos los problemas» resuelto como la unión de los filtros marcados como problema. */
function predicados(pantalla: PantallaRastreador): Record<string, SQL> {
  const base = (pantalla === "paginas" ? PAGINAS : pantalla === "enlaces" ? ENLACES : IMAGENES) as Record<string, SQL>;
  const unidos = CATALOGO_RASTREADOR[pantalla].filter((x) => x.problema).map((x) => sql`(${base[x.clave]})`);
  // Un bloque vacío no puede pasar: cada pantalla tiene filtros de problema.
  return { ...base, "todos-problemas": sql`(${sql.join(unidos, sql` or `)})` };
}
const PREDICADOS = { paginas: predicados("paginas"), enlaces: predicados("enlaces"), imagenes: predicados("imagenes") } as const;

const CLAVES = { paginas: CLAVES_PAGINAS, enlaces: CLAVES_ENLACES, imagenes: CLAVES_IMAGENES } as const;

const ORDEN_SQL: Record<OrdenPaginas, SQL> = {
  posicion: sql`b.position`,
  url: sql`b.url`,
  codigo: sql`b.status_code`,
  tiempo: sql`b.response_ms`,
  palabras: sql`b.words`,
  profundidad: sql`b.click_depth`,
  entrantes: sql`b.inbound_links`,
};

/** Origen de cada pantalla: una subconsulta acotada a espacio, web y auditoría. Los duplicados y `sin_alt` ya vienen calculados en la ingesta. */
function origen(pantalla: PantallaRastreador, workspaceId: string, siteId: string, auditId: string): SQL {
  const alcance = (t: string) => sql`${sql.raw(t)}.workspace_id = ${workspaceId} and ${sql.raw(t)}.site_id = ${siteId} and ${sql.raw(t)}.audit_id = ${auditId}`;
  if (pantalla === "paginas") return sql`(select p.* from seo_page p where ${alcance("p")}) b`;
  if (pantalla === "enlaces") return sql`(select l.* from seo_link l where ${alcance("l")} and l.kind <> 'imagen') b`;
  return sql`(select i.* from seo_image i where ${alcance("i")}) b`;
}

export const entradaLecturaRastreador = z.object({
  filtro: z.string().max(60).catch(""),
  q: z.string().trim().max(200).catch(""),
  orden: z.enum(ORDENES_PAGINAS).catch("posicion"),
  sentido: z.enum(SENTIDOS).catch("asc"),
  pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
});
export type EntradaLecturaRastreador = z.infer<typeof entradaLecturaRastreador>;

/** Un filtro desconocido cae al primero del catálogo (el de «todas»). */
export function filtroValido(pantalla: PantallaRastreador, filtro: string): string {
  return (CLAVES[pantalla] as readonly string[]).includes(filtro) ? filtro : CLAVES[pantalla][0]!;
}

const escaparLike = (valor: string) => valor.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface FilaPaginaRastreo {
  id: string;
  url: string;
  finalUrl: string | null;
  statusCode: number | null;
  responseMs: number | null;
  words: number | null;
  clickDepth: number | null;
  title: string | null;
  description: string | null;
  h1Count: number;
  inboundLinks: number;
  internalLinksOut: number;
  externalLinksOut: number;
  canonicalState: string;
  canonicalUrl: string | null;
  sizeBytes: number | null;
}

export interface ResumenRastreador {
  auditId: string | null;
  finishedAt: Date | null;
  detalleIncompleto: boolean;
  linksTruncados: boolean;
  imagenesTruncadas: boolean;
  aparicionesTruncadas: boolean;
  /** Recuento por clave de filtro y pantalla (destinos únicos en enlaces e imágenes). */
  recuentos: Record<PantallaRastreador, Record<string, number>>;
}

type Fila = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0);

const LIMITE_DETALLE = 100;

function filaPagina(x: Fila): FilaPaginaRastreo {
  return {
    id: String(x.id),
    url: String(x.url),
    finalUrl: (x.final_url as string | null) ?? null,
    statusCode: x.status_code === null ? null : num(x.status_code),
    responseMs: x.response_ms === null ? null : num(x.response_ms),
    words: x.words === null ? null : num(x.words),
    clickDepth: x.click_depth === null ? null : num(x.click_depth),
    title: (x.title as string | null) ?? null,
    description: (x.description as string | null) ?? null,
    h1Count: num(x.h1_count),
    inboundLinks: num(x.inbound_links),
    internalLinksOut: num(x.internal_links_out),
    externalLinksOut: num(x.external_links_out),
    canonicalState: String(x.canonical_state),
    canonicalUrl: (x.canonical_url as string | null) ?? null,
    sizeBytes: x.size_bytes === null ? null : num(x.size_bytes),
  };
}

/** Cursor de la paginación por claves de la exportación: valor de la columna de orden (nulo si falta) y posición de desempate. */
export interface CursorPaginas {
  valor: string | number | null;
  posicion: number;
}

export interface DetallePaginaRastreo {
  pagina: FilaPaginaRastreo;
  h1Text: string | null;
  h2Count: number;
  resourceType: string | null;
  titleLength: number | null;
  descriptionLength: number | null;
  /** Claves de los filtros de problema que cumple la página. */
  problemas: string[];
  salientes: { url: string; tipo: string; ambito: string; roto: boolean; statusCode: number | null; anchor: string | null; nofollow: boolean }[];
  entrantes: { origen: string; anchor: string | null; nofollow: boolean }[];
  imagenes: { url: string; alt: string | null; rota: boolean; sizeBytes: number | null }[];
}

/** Lectura del detalle del rastreo de la última auditoría terminada; todo filtra por espacio y web. */
export function createSeoCrawlerRepository(db: Database, workspaceId: string) {
  async function ultimaAuditoria(siteId: string) {
    const r = await db.execute(sql`select id, finished_at, detalle_incompleto, links_truncados, imagenes_truncadas, apariciones_truncadas
      from seo_audit where workspace_id = ${workspaceId} and site_id = ${siteId} and status = 'terminada' and detalle_guardado_at is not null
      order by finished_at desc nulls last limit 1`);
    return (r.rows as Fila[])[0];
  }
  function condicionesPaginas(entrada: EntradaLecturaRastreador): SQL {
    const filtro = filtroValido("paginas", entrada.filtro);
    const q = entrada.q === "" ? sql`true` : sql`(b.url ilike ${`%${escaparLike(entrada.q)}%`} or b.final_url ilike ${`%${escaparLike(entrada.q)}%`} or b.title ilike ${`%${escaparLike(entrada.q)}%`})`;
    return sql`${PREDICADOS.paginas[filtro]!} and ${q}`;
  }
  const COLUMNAS_PAGINA = sql`b.id, b.url, b.final_url, b.status_code, b.response_ms, b.words, b.click_depth, b.title, b.description, b.h1_count,
        b.inbound_links, b.internal_links_out, b.external_links_out, b.canonical_state, b.canonical_url, b.size_bytes`;
  const ordenPaginas = (entrada: EntradaLecturaRastreador) => sql`${ORDEN_SQL[entrada.orden]} ${entrada.sentido === "desc" ? sql`desc` : sql`asc`} nulls last, b.position`;
  async function seleccionarPaginas(siteId: string, auditId: string, entrada: EntradaLecturaRastreador, desde: number, limite: number): Promise<{ filas: FilaPaginaRastreo[]; total: number }> {
    const r = await db.execute(sql`select ${COLUMNAS_PAGINA}, count(*) over () as total
      from ${origen("paginas", workspaceId, siteId, auditId)}
      where ${condicionesPaginas(entrada)}
      order by ${ordenPaginas(entrada)}
      limit ${limite} offset ${desde}`);
    const filas = r.rows as Fila[];
    return { total: num(filas[0]?.total), filas: filas.map(filaPagina) };
  }
  return {
    ultimaAuditoria,

    /** Recuentos de todos los filtros de la pantalla en una sola consulta. */
    async resumen(siteId: string): Promise<ResumenRastreador> {
      const a = await ultimaAuditoria(siteId);
      const vacio = { paginas: {}, enlaces: {}, imagenes: {} } as ResumenRastreador["recuentos"];
      if (!a) return { auditId: null, finishedAt: null, detalleIncompleto: false, linksTruncados: false, imagenesTruncadas: false, aparicionesTruncadas: false, recuentos: vacio };
      const auditId = String(a.id);
      const recuentos = { paginas: {}, enlaces: {}, imagenes: {} } as ResumenRastreador["recuentos"];
      for (const pantalla of ["paginas", "enlaces", "imagenes"] as const) {
        const columnas = CLAVES[pantalla].map((k) => sql`count(*) filter (where ${PREDICADOS[pantalla][k]!}) as ${sql.identifier(k)}`);
        const r = await db.execute(sql`select ${sql.join(columnas, sql`, `)} from ${origen(pantalla, workspaceId, siteId, auditId)}`);
        const fila = ((r.rows as Fila[])[0] ?? {}) as Fila;
        for (const k of CLAVES[pantalla]) recuentos[pantalla][k] = num(fila[k]);
      }
      return {
        auditId,
        finishedAt: a.finished_at ? new Date(String(a.finished_at)) : null,
        detalleIncompleto: a.detalle_incompleto === true,
        linksTruncados: a.links_truncados === true,
        imagenesTruncadas: a.imagenes_truncadas === true,
        aparicionesTruncadas: a.apariciones_truncadas === true,
        recuentos,
      };
    },

    /** Una página de páginas rastreadas con filtro, búsqueda por URL y título y orden de lista cerrada. */
    async listaPaginas(siteId: string, entrada: EntradaLecturaRastreador): Promise<{ filas: FilaPaginaRastreo[]; total: number; pagina: number }> {
      const a = await ultimaAuditoria(siteId);
      if (!a) return { filas: [], total: 0, pagina: 1 };
      const { filas, total } = await seleccionarPaginas(siteId, String(a.id), entrada, (entrada.pagina - 1) * TAMANO_PAGINA_RASTREADOR, TAMANO_PAGINA_RASTREADOR);
      return { filas, total, pagina: entrada.pagina };
    },

    /** Cuántas páginas cumplen filtro y búsqueda en una auditoría fija; la exportación lo usa para detectar un flujo cortado. */
    async contarPaginas(siteId: string, auditId: string, entrada: EntradaLecturaRastreador): Promise<number> {
      const r = await db.execute(sql`select count(*) as total from ${origen("paginas", workspaceId, siteId, auditId)} where ${condicionesPaginas(entrada)}`);
      return num((r.rows as Fila[])[0]?.total);
    },

    /**
     * Lote de la exportación con paginación por claves: mismas condiciones y orden que la lista, sobre una auditoría fija, y cada lote
     * continúa tras el cursor (valor de orden y posición) en lugar de recorrer de nuevo lo anterior. Devuelve el cursor del último
     * elemento, o nulo si ya no queda nada.
     */
    async lotePaginas(siteId: string, auditId: string, entrada: EntradaLecturaRastreador, despues: CursorPaginas | null, limite: number): Promise<{ filas: FilaPaginaRastreo[]; siguiente: CursorPaginas | null }> {
      const col = ORDEN_SQL[entrada.orden];
      const cmp = entrada.sentido === "desc" ? sql`<` : sql`>`;
      const tras = !despues
        ? sql`true`
        : despues.valor === null
          ? sql`(${col} is null and b.position > ${despues.posicion})`
          : sql`((${col} ${cmp} ${despues.valor}) or (${col} = ${despues.valor} and b.position > ${despues.posicion}) or ${col} is null)`;
      const r = await db.execute(sql`select ${COLUMNAS_PAGINA}, ${col} as orden_valor, b.position as orden_posicion
        from ${origen("paginas", workspaceId, siteId, auditId)}
        where ${condicionesPaginas(entrada)} and ${tras}
        order by ${ordenPaginas(entrada)}
        limit ${limite}`);
      const filas = r.rows as Fila[];
      const ultima = filas[filas.length - 1];
      const valor = ultima?.orden_valor;
      return { filas: filas.map(filaPagina), siguiente: ultima ? { valor: valor === null || valor === undefined ? null : typeof valor === "number" ? valor : String(valor), posicion: num(ultima.orden_posicion) } : null };
    },

    /** Todo lo que se sabe de una página del último rastreo: campos, problemas que cumple y enlaces e imágenes con ella. */
    async detallePagina(siteId: string, pageId: string): Promise<DetallePaginaRastreo | null> {
      const a = await ultimaAuditoria(siteId);
      if (!a) return null;
      const auditId = String(a.id);
      const alcance = (t: string) => sql`${sql.raw(t)}.workspace_id = ${workspaceId} and ${sql.raw(t)}.site_id = ${siteId} and ${sql.raw(t)}.audit_id = ${auditId}`;
      const claves = CLAVES_PAGINAS.filter((k) => k !== "todas" && k !== "todos-problemas");
      const columnas = claves.map((k) => sql`(${PREDICADOS.paginas[k]!}) as ${sql.identifier(k)}`);
      const r = await db.execute(sql`select b.*, ${sql.join(columnas, sql`, `)} from ${origen("paginas", workspaceId, siteId, auditId)} where b.id = ${pageId} limit 1`);
      const x = (r.rows as Fila[])[0];
      if (!x) return null;
      const url = String(x.url);
      const salientes = await db.execute(sql`select l.url, l.kind, l.scope, l.is_broken, l.status_code, s.anchor, s.nofollow
        from seo_link_source s join seo_link l on l.id = s.link_id and l.workspace_id = s.workspace_id
        where ${alcance("s")} and s.page_url = ${url} order by s.position limit ${LIMITE_DETALLE}`);
      const entrantes = await db.execute(sql`select s.page_url, s.anchor, s.nofollow
        from seo_link l join seo_link_source s on s.link_id = l.id
        where ${alcance("l")} and l.url = ${url} order by s.position limit ${LIMITE_DETALLE}`);
      const imagenes = await db.execute(sql`select i.url, s.alt, i.is_broken, i.size_bytes
        from seo_image_source s join seo_image i on i.id = s.image_id and i.workspace_id = s.workspace_id
        where ${alcance("s")} and s.page_url = ${url} order by s.position limit ${LIMITE_DETALLE}`);
      const problemas = CATALOGO_RASTREADOR.paginas.filter((f) => f.problema && x[f.clave] === true).map((f) => f.clave);
      return {
        pagina: filaPagina(x),
        h1Text: (x.h1_text as string | null) ?? null,
        h2Count: num(x.h2_count),
        resourceType: (x.resource_type as string | null) ?? null,
        titleLength: x.title_length === null ? null : num(x.title_length),
        descriptionLength: x.description_length === null ? null : num(x.description_length),
        problemas,
        salientes: (salientes.rows as Fila[]).map((e) => ({ url: String(e.url), tipo: String(e.kind), ambito: String(e.scope), roto: e.is_broken === true, statusCode: e.status_code === null ? null : num(e.status_code), anchor: (e.anchor as string | null) ?? null, nofollow: e.nofollow === true })),
        entrantes: (entrantes.rows as Fila[]).map((e) => ({ origen: String(e.page_url), anchor: (e.anchor as string | null) ?? null, nofollow: e.nofollow === true })),
        imagenes: (imagenes.rows as Fila[]).map((e) => ({ url: String(e.url), alt: (e.alt as string | null) ?? null, rota: e.is_broken === true, sizeBytes: e.size_bytes === null ? null : num(e.size_bytes) })),
      };
    },
  };
}
export type SeoCrawlerRepository = ReturnType<typeof createSeoCrawlerRepository>;
