import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../connection";
import { TAMANO_PAGINA_RASTREADOR, TOPE_ORIGENES, type OrdenEnlaces, type OrdenImagenes } from "../../../shared/rastreador-filtros";
import type { FilaEnlaceUi, FilaImagenUi, OrigenDestinoUi, TipoDestino } from "../../../shared/rastreador-destinos";
import { PREDICADOS, escaparLike, filtroValido, origen } from "./seo-crawler-sql";

type Fila = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0);
const numONulo = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));

export interface EntradaDestinos<O extends string> {
  filtro: string;
  q: string;
  orden: O;
  sentido: "asc" | "desc";
  pagina: number;
}

/** Cursor de la exportación: valor de la columna de orden (nulo si falta) e identificador de desempate. */
export interface CursorDestinos {
  valor: string | number | null;
  id: string;
}

const ORDEN_ENLACES: Record<OrdenEnlaces, SQL> = { url: sql`b.url`, usos: sql`b.uses`, codigo: sql`b.status_code` };
const ORDEN_IMAGENES: Record<OrdenImagenes, SQL> = { url: sql`b.url`, usos: sql`b.uses`, codigo: sql`b.status_code`, tamano: sql`b.size_bytes` };

const COLUMNAS_ENLACE = sql`b.id, b.url, b.kind, b.scope, b.scheme, b.uses, b.nofollow_uses, b.empty_anchor_uses, b.is_broken, b.status_code`;
const COLUMNAS_IMAGEN = sql`b.id, b.url, b.scope, b.format, b.uses, b.missing_alt_uses, b.size_bytes, b.is_broken, b.status_code, b.width, b.height`;

const filaEnlace = (x: Fila): FilaEnlaceUi => ({
  id: String(x.id), url: String(x.url), tipo: String(x.kind), ambito: String(x.scope), esquema: String(x.scheme), usos: num(x.uses),
  usosNofollow: num(x.nofollow_uses), usosAnclaVacia: num(x.empty_anchor_uses), roto: x.is_broken === true, statusCode: numONulo(x.status_code),
});
const filaImagen = (x: Fila): FilaImagenUi => ({
  id: String(x.id), url: String(x.url), ambito: String(x.scope), formato: (x.format as string | null) ?? null, usos: num(x.uses), usosSinAlt: num(x.missing_alt_uses),
  sizeBytes: numONulo(x.size_bytes), roto: x.is_broken === true, statusCode: numONulo(x.status_code), width: numONulo(x.width), height: numONulo(x.height),
});

/** Lectura de los destinos únicos (enlaces e imágenes) del último rastreo; todo filtra por espacio, web y auditoría. */
export function createDestinosReader(db: Database, workspaceId: string) {
  function lector<O extends string, F>(tipo: TipoDestino, ordenes: Record<O, SQL>, columnas: SQL, mapa: (x: Fila) => F) {
    const condiciones = (entrada: EntradaDestinos<O>): SQL => {
      const filtro = filtroValido(tipo, entrada.filtro);
      const patron = `%${escaparLike(entrada.q)}%`;
      const q = entrada.q === "" ? sql`true` : sql`b.url ilike ${patron}`;
      return sql`${PREDICADOS[tipo][filtro]!} and ${q}`;
    };
    const orden = (entrada: EntradaDestinos<O>) => sql`${ordenes[entrada.orden]} ${entrada.sentido === "desc" ? sql`desc` : sql`asc`} nulls last, b.id`;
    const contar = async (siteId: string, auditId: string, entrada: EntradaDestinos<O>): Promise<number> => {
      const r = await db.execute(sql`select count(*) as total from ${origen(tipo, workspaceId, siteId, auditId)} where ${condiciones(entrada)}`);
      return num((r.rows as Fila[])[0]?.total);
    };
    return {
      async lista(siteId: string, auditId: string, entrada: EntradaDestinos<O>): Promise<{ filas: F[]; total: number; apariciones: number; pagina: number }> {
        const leer = async (pagina: number) => {
          const r = await db.execute(sql`select ${columnas}, count(*) over () as total, coalesce(sum(b.uses) over (), 0) as apariciones
            from ${origen(tipo, workspaceId, siteId, auditId)}
            where ${condiciones(entrada)}
            order by ${orden(entrada)}
            limit ${TAMANO_PAGINA_RASTREADOR} offset ${(pagina - 1) * TAMANO_PAGINA_RASTREADOR}`);
          return r.rows as Fila[];
        };
        let pagina = entrada.pagina;
        let filas = await leer(pagina);
        // Una página fuera de rango no trae filas ni totales: se ajusta a la última con datos.
        if (filas.length === 0 && pagina > 1) {
          const total = await contar(siteId, auditId, entrada);
          if (total > 0) {
            pagina = Math.ceil(total / TAMANO_PAGINA_RASTREADOR);
            filas = await leer(pagina);
          }
        }
        return { total: num(filas[0]?.total), apariciones: num(filas[0]?.apariciones), filas: filas.map(mapa), pagina };
      },
      contar,
      /** Lote de la exportación con paginación por claves: mismas condiciones y orden que la lista, sobre una auditoría fija. */
      async lote(siteId: string, auditId: string, entrada: EntradaDestinos<O>, despues: CursorDestinos | null, limite: number): Promise<{ filas: F[]; siguiente: CursorDestinos | null }> {
        const col = ordenes[entrada.orden];
        const cmp = entrada.sentido === "desc" ? sql`<` : sql`>`;
        const tras = !despues
          ? sql`true`
          : despues.valor === null
            ? sql`(${col} is null and b.id > ${despues.id})`
            : sql`((${col} ${cmp} ${despues.valor}) or (${col} = ${despues.valor} and b.id > ${despues.id}) or ${col} is null)`;
        const r = await db.execute(sql`select ${columnas}, ${col} as orden_valor
          from ${origen(tipo, workspaceId, siteId, auditId)}
          where ${condiciones(entrada)} and ${tras}
          order by ${orden(entrada)}
          limit ${limite}`);
        const filas = r.rows as Fila[];
        const ultima = filas[filas.length - 1];
        const valor = ultima?.orden_valor;
        return { filas: filas.map(mapa), siguiente: ultima ? { valor: valor === null || valor === undefined ? null : typeof valor === "number" ? valor : String(valor), id: String(ultima.id) } : null };
      },
    };
  }

  /** Apariciones de un destino (página de origen y texto ancla o alt) en una auditoría fija; nulo si el destino no es de esta web. */
  async function origenes(tipo: TipoDestino, siteId: string, auditId: string, destinoId: string): Promise<{ destino: { url: string; usos: number }; total: number; origenes: OrigenDestinoUi[] } | null> {
    const tabla = tipo === "enlaces" ? { destino: sql`seo_link`, fuente: sql`seo_link_source`, clave: sql`link_id`, texto: sql`s.anchor`, nofollow: sql`s.nofollow` } : { destino: sql`seo_image`, fuente: sql`seo_image_source`, clave: sql`image_id`, texto: sql`s.alt`, nofollow: sql`false` };
    const d = await db.execute(sql`select b.url, b.uses from ${origen(tipo, workspaceId, siteId, auditId)} where b.id = ${destinoId}`);
    const destino = (d.rows as Fila[])[0];
    if (!destino) return null;
    const r = await db.execute(sql`select s.page_url, ${tabla.texto} as texto, ${tabla.nofollow} as nofollow, count(*) over () as total
      from ${tabla.fuente} s
      where s.${tabla.clave} = ${destinoId} and s.workspace_id = ${workspaceId} and s.site_id = ${siteId} and s.audit_id = ${auditId}
      order by s.position limit ${TOPE_ORIGENES}`);
    const filas = r.rows as Fila[];
    return {
      destino: { url: String(destino.url), usos: num(destino.uses) },
      total: num(filas[0]?.total),
      origenes: filas.map((x) => ({ pageUrl: String(x.page_url), texto: (x.texto as string | null) ?? null, nofollow: x.nofollow === true })),
    };
  }

  return { enlaces: lector("enlaces", ORDEN_ENLACES, COLUMNAS_ENLACE, filaEnlace), imagenes: lector("imagenes", ORDEN_IMAGENES, COLUMNAS_IMAGEN, filaImagen), origenes };
}
