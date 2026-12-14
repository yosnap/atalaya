/** Predicados, orígenes y orden en SQL del detalle del rastreo; los comparten las lecturas de páginas, enlaces e imágenes. */
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  CATALOGO_RASTREADOR,
  CLAVES_ENLACES,
  CLAVES_IMAGENES,
  CLAVES_PAGINAS,
  ORDENES_PAGINAS,
  SENTIDOS,
  UMBRALES_RASTREADOR as U,
  type ClaveFiltroEnlace,
  type ClaveFiltroImagen,
  type ClaveFiltroPagina,
  type OrdenPaginas,
  type PantallaRastreador,
} from "../../../shared/rastreador-filtros";

/** Predicados SQL de cada filtro; el tipo exige una entrada por cada clave del catálogo. */
const ok = sql`(b.status_code between 200 and 299)`;
/** Página que cuenta para las comprobaciones de contenido: indexable o con indexabilidad desconocida (rastreos anteriores). */
const okIndexable = sql`(b.status_code between 200 and 299 and b.indexable is distinct from false)`;
const PAGINAS: Record<ClaveFiltroPagina, SQL> = {
  todas: sql`true`,
  "todos-problemas": sql`false`, // se sustituye por la unión de los filtros de problema
  "exito-2xx": sql`b.status_code between 200 and 299`,
  "redirecciones-3xx": sql`b.status_code between 300 and 399`,
  "errores-cliente-4xx": sql`b.status_code between 400 and 499`,
  "errores-servidor-5xx": sql`b.status_code between 500 and 599`,
  lentas: sql`b.response_ms > ${U.lentaMs}`,
  "contenido-ligero": sql`${okIndexable} and b.words < ${U.ligeraPalabras}`,
  profundas: sql`b.click_depth > ${U.profundaClics}`,
  "titulo-faltante": sql`${okIndexable} and coalesce(b.title_length, 0) = 0`,
  "titulo-corto": sql`${okIndexable} and b.title_length between 1 and ${U.tituloMin - 1}`,
  "titulo-largo": sql`${okIndexable} and b.title_length > ${U.tituloMax}`,
  "titulo-duplicado": sql`${okIndexable} and b.dup_title > 1`,
  "descripcion-faltante": sql`${okIndexable} and coalesce(b.description_length, 0) = 0`,
  "descripcion-breve": sql`${okIndexable} and b.description_length between 1 and ${U.descripcionMin - 1}`,
  "descripcion-larga": sql`${okIndexable} and b.description_length > ${U.descripcionMax}`,
  "descripcion-duplicada": sql`${okIndexable} and b.dup_description > 1`,
  "h1-faltante": sql`${okIndexable} and b.h1_count = 0`,
  "h1-multiple": sql`${okIndexable} and b.h1_count > 1`,
  "h1-duplicado": sql`${okIndexable} and b.dup_h1 > 1`,
  "h2-faltante": sql`${ok} and b.h2_count = 0`,
  "canonical-faltante": sql`${ok} and b.canonical_state = 'ninguna'`,
  "canonical-distinta": sql`${ok} and b.canonical_state = 'otra'`,
  "canonical-duplicada": sql`${ok} and b.dup_canonical > 1`,
  "con-esquema": sql`${ok} and b.has_schema`,
  "sin-esquema": sql`${ok} and not b.has_schema`,
  "og-incompletas": sql`${ok} and not b.og_complete`,
  "twitter-incompleta": sql`${ok} and not b.twitter_complete`,
  "imagenes-sin-alt": sql`b.sin_alt and b.indexable is distinct from false`,
  "no-indexables": sql`b.indexable = false`,
  "no-indexable-estado": sql`b.non_indexable_reason = 'estado-no-2xx'`,
  "no-indexable-robots": sql`b.non_indexable_reason = 'bloqueada-robots'`,
  "no-indexable-noindex": sql`b.non_indexable_reason = 'noindex'`,
  "no-indexable-canonica": sql`b.non_indexable_reason = 'canonica-otra'`,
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
export const PREDICADOS = { paginas: predicados("paginas"), enlaces: predicados("enlaces"), imagenes: predicados("imagenes") } as const;

export const CLAVES = { paginas: CLAVES_PAGINAS, enlaces: CLAVES_ENLACES, imagenes: CLAVES_IMAGENES } as const;

export const ORDEN_SQL: Record<OrdenPaginas, SQL> = {
  posicion: sql`b.position`,
  url: sql`b.url`,
  codigo: sql`b.status_code`,
  tiempo: sql`b.response_ms`,
  palabras: sql`b.words`,
  profundidad: sql`b.click_depth`,
  entrantes: sql`b.inbound_links`,
};

/** Origen de cada pantalla: una subconsulta acotada a espacio, web y auditoría. Los duplicados y `sin_alt` ya vienen calculados en la ingesta. */
export function origen(pantalla: PantallaRastreador, workspaceId: string, siteId: string, auditId: string): SQL {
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

export const escaparLike = (valor: string) => valor.replace(/[\\%_]/g, (c) => `\\${c}`);

