import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../connection";
import { CATALOGO_RASTREADOR, CLAVES_PAGINAS, TAMANO_PAGINA_RASTREADOR, type PantallaRastreador } from "../../../shared/rastreador-filtros";
import { AUDITORIAS_CON_DETALLE } from "../../seo/crawler-persist";
import { createComparativaReader } from "./seo-crawler-comparativa";
import { createDestinosReader } from "./seo-crawler-destinos";
import { CLAVES, ORDEN_SQL, PREDICADOS, entradaLecturaRastreador, escaparLike, filtroValido, origen, type EntradaLecturaRastreador } from "./seo-crawler-sql";

export { entradaLecturaRastreador, filtroValido, type EntradaLecturaRastreador };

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
  /** `null` cuando el rastreo no trajo el dato (rastreos anteriores). */
  indexable: boolean | null;
  nonIndexableReason: string | null;
}

export interface AuditoriaElegible {
  id: string;
  finishedAt: Date | null;
  healthScore: number | null;
  pagesCrawled: number | null;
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
    indexable: x.indexable === null || x.indexable === undefined ? null : x.indexable === true || x.indexable === "t",
    nonIndexableReason: (x.non_indexable_reason as string | null) ?? null,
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
  /**
   * Auditoría terminada con detalle de la web. Con `rastreo` se elige esa (solo si es de la web y espacio y conserva detalle);
   * si no existe o no cumple, cae a la más reciente.
   */
  async function ultimaAuditoria(siteId: string, rastreo?: string) {
    const columnas = sql`id, finished_at, health_score, detalle_incompleto, links_truncados, imagenes_truncadas, apariciones_truncadas`;
    const base = sql`from seo_audit where workspace_id = ${workspaceId} and site_id = ${siteId} and status = 'terminada' and detalle_guardado_at is not null`;
    if (rastreo) {
      const elegida = await db.execute(sql`select ${columnas} ${base} and id = ${rastreo} limit 1`);
      if ((elegida.rows as Fila[])[0]) return (elegida.rows as Fila[])[0];
    }
    const r = await db.execute(sql`select ${columnas} ${base} order by finished_at desc nulls last limit 1`);
    return (r.rows as Fila[])[0];
  }
  /** Las auditorías terminadas con detalle (como mucho {@link AUDITORIAS_CON_DETALLE}, lo que conserva la poda), de la más reciente a la más antigua. */
  async function auditoriasConDetalle(siteId: string): Promise<AuditoriaElegible[]> {
    const r = await db.execute(sql`select id, finished_at, health_score, pages_crawled
      from seo_audit where workspace_id = ${workspaceId} and site_id = ${siteId} and status = 'terminada' and detalle_guardado_at is not null
      order by finished_at desc nulls last, id desc limit ${AUDITORIAS_CON_DETALLE}`);
    return (r.rows as Fila[]).map((x) => ({ id: String(x.id), finishedAt: x.finished_at ? new Date(String(x.finished_at)) : null, healthScore: x.health_score === null ? null : num(x.health_score), pagesCrawled: x.pages_crawled === null ? null : num(x.pages_crawled) }));
  }
  function condicionesPaginas(entrada: EntradaLecturaRastreador): SQL {
    const filtro = filtroValido("paginas", entrada.filtro);
    const q = entrada.q === "" ? sql`true` : sql`(b.url ilike ${`%${escaparLike(entrada.q)}%`} or b.final_url ilike ${`%${escaparLike(entrada.q)}%`} or b.title ilike ${`%${escaparLike(entrada.q)}%`})`;
    return sql`${PREDICADOS.paginas[filtro]!} and ${q}`;
  }
  const COLUMNAS_PAGINA = sql`b.id, b.url, b.final_url, b.status_code, b.response_ms, b.words, b.click_depth, b.title, b.description, b.h1_count,
        b.inbound_links, b.internal_links_out, b.external_links_out, b.canonical_state, b.canonical_url, b.size_bytes, b.indexable, b.non_indexable_reason`;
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
  async function contarPaginas(siteId: string, auditId: string, entrada: EntradaLecturaRastreador): Promise<number> {
    const r = await db.execute(sql`select count(*) as total from ${origen("paginas", workspaceId, siteId, auditId)} where ${condicionesPaginas(entrada)}`);
    return num((r.rows as Fila[])[0]?.total);
  }
  return {
    ultimaAuditoria,
    auditoriasConDetalle,
    destinos: createDestinosReader(db, workspaceId),
    /**
     * Todas las páginas de la última auditoría con detalle, con su código, su destino de redirección, su canónica y los
     * enlaces internos entrantes (`null` si la web no tiene ninguna). Lo usa «Ganancias rápidas» para cruzarlo con Search Console.
     */
    async enlacesEntrantes(siteId: string): Promise<{ auditId: string; finishedAt: Date | null; incompleto: boolean; paginas: { url: string; entrantes: number; estado: number | null; destino: string | null; canonica: string | null }[] } | null> {
      const a = await ultimaAuditoria(siteId);
      if (!a) return null;
      const auditId = String(a.id);
      const r = await db.execute(sql`select b.url, b.inbound_links, b.status_code, b.final_url, b.canonical_state from ${origen("paginas", workspaceId, siteId, auditId)}`);
      // Con el detalle, los enlaces o las apariciones truncados, los entrantes guardados son un mínimo, no la cifra real.
      const incompleto = a.detalle_incompleto === true || a.links_truncados === true || a.apariciones_truncadas === true;
      return { auditId, finishedAt: a.finished_at ? new Date(String(a.finished_at)) : null, incompleto, paginas: (r.rows as Fila[]).map((x) => ({ url: String(x.url), entrantes: num(x.inbound_links), estado: x.status_code === null || x.status_code === undefined ? null : num(x.status_code), destino: x.final_url ? String(x.final_url) : null, canonica: x.canonical_state ? String(x.canonical_state) : null })) };
    },
    comparativa: createComparativaReader(db, workspaceId),

    /** Recuentos de todos los filtros de la pantalla en una sola consulta. */
    async resumen(siteId: string, rastreo?: string): Promise<ResumenRastreador> {
      const a = await ultimaAuditoria(siteId, rastreo);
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
    async listaPaginas(siteId: string, entrada: EntradaLecturaRastreador, rastreo?: string): Promise<{ filas: FilaPaginaRastreo[]; total: number; pagina: number }> {
      const a = await ultimaAuditoria(siteId, rastreo);
      if (!a) return { filas: [], total: 0, pagina: 1 };
      const auditId = String(a.id);
      let pagina = entrada.pagina;
      let { filas, total } = await seleccionarPaginas(siteId, auditId, entrada, (pagina - 1) * TAMANO_PAGINA_RASTREADOR, TAMANO_PAGINA_RASTREADOR);
      // Una página fuera de rango no trae filas ni total: se ajusta a la última con datos.
      if (filas.length === 0 && pagina > 1) {
        const contados = await contarPaginas(siteId, auditId, entrada);
        if (contados > 0) {
          pagina = Math.ceil(contados / TAMANO_PAGINA_RASTREADOR);
          ({ filas, total } = await seleccionarPaginas(siteId, auditId, entrada, (pagina - 1) * TAMANO_PAGINA_RASTREADOR, TAMANO_PAGINA_RASTREADOR));
        }
      }
      return { filas, total, pagina };
    },

    /** Cuántas páginas cumplen filtro y búsqueda en una auditoría fija; la exportación lo usa para detectar un flujo cortado. */
    contarPaginas,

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
    async detallePagina(siteId: string, pageId: string, rastreo?: string): Promise<DetallePaginaRastreo | null> {
      const a = await ultimaAuditoria(siteId, rastreo);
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
