import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, like, lt, sql } from "drizzle-orm";
import type { Database } from "../db";
import { gscReportCache } from "../db/schema";
import type { FilaCruda } from "./gsc-agregacion";

/** Vigencia de una lectura cruda: 12 horas. */
export const GSC_CACHE_TTL_MS = 12 * 3_600_000;
/** Entradas máximas por web; al llegar al tope se sustituye la caducada o, si no hay, la menos usada (el rol web no borra). */
export const GSC_CACHE_MAX_POR_WEB = 40;
/** Una entrada leída no se marca como usada más de una vez por este plazo (evita una escritura por cada vista). */
export const GSC_CACHE_TOQUE_MS = 3_600_000;
/** Lecturas ya parseadas que se conservan en memoria del proceso (varias vistas seguidas reutilizan la misma lectura). */
export const GSC_MEMO_MAX = 8;

export interface LecturaCruda {
  filas: FilaCruda[];
  /** Google devolvió el máximo de filas de una petición: puede faltar cola. */
  truncado: boolean;
}

export interface CacheIds {
  workspaceId: string;
  siteId: string;
}

/** Propiedad de Search Console de la que sale la lectura: forma parte de la clave. */
export interface PropiedadCache {
  accountId: string;
  site: string;
}

/** Fallo de la caché en la base de datos, distinto de un fallo de Google. */
export class ErrorCacheGsc extends Error {
  constructor(readonly causa: unknown) {
    super("No se ha podido leer ni guardar la lectura de Search Console en la base de datos.");
    this.name = "ErrorCacheGsc";
  }
}

const enVuelo = new Map<string, Promise<LecturaCruda>>();
interface EntradaMemo {
  lectura: LecturaCruda;
  expira: number;
  toque: number;
}
const memo = new Map<string, EntradaMemo>();

/** Vacía la memoria del proceso (pruebas). */
export function vaciarMemoGsc(): void {
  memo.clear();
}

function huellaPropiedad(propiedad: PropiedadCache): string {
  return createHash("sha256").update(`${propiedad.accountId}\n${propiedad.site}`).digest("hex").slice(0, 12);
}

/** Prefijo de todas las lecturas de una propiedad y un periodo (para localizarlas sin conocer las dimensiones). */
export function prefijoCache(propiedad: PropiedadCache, periodo: { from: string; to: string }): string {
  return `${huellaPropiedad(propiedad)}:${periodo.from}:${periodo.to}:`;
}

/** Tipo de búsqueda de la API de Search Console; `web` no añade nada a la clave (las lecturas anteriores siguen valiendo). */
export type TipoApiGsc = "web" | "image" | "video" | "news";

/** Opciones que distinguen una lectura de la lectura base: el tipo de búsqueda y la consulta a la que se acota. */
export interface OpcionesClaveGsc {
  tipo?: TipoApiGsc;
  consulta?: string;
  /** Expresión RE2 que acota la lectura a las URL de una página (variantes de barra final y `www`). */
  pagina?: string;
}

/**
 * Clave de la lectura: propiedad (cuenta y sitio de Search Console), periodo, dimensiones y tipo de búsqueda; nunca
 * filtros de pantalla, orden ni página. Una lectura acotada a una consulta (páginas de esa consulta) lleva además la
 * huella de la consulta. Al reenlazar la web a otra propiedad o cuenta la clave cambia y no se sirve nada de la anterior.
 */
export function claveCache(propiedad: PropiedadCache, periodo: { from: string; to: string }, dimensiones: readonly string[], opciones: OpcionesClaveGsc = {}): string {
  const base = `${prefijoCache(propiedad, periodo)}${dimensiones.length === 0 ? "total" : dimensiones.join("+")}`;
  const tipo = opciones.tipo && opciones.tipo !== "web" ? `@${opciones.tipo}` : "";
  const consulta = opciones.consulta !== undefined ? `|q:${createHash("sha256").update(opciones.consulta).digest("hex").slice(0, 16)}` : "";
  const pagina = opciones.pagina !== undefined ? `|p:${createHash("sha256").update(opciones.pagina).digest("hex").slice(0, 16)}` : "";
  return `${base}${tipo}${consulta}${pagina}`;
}

/** Dimensiones de una clave ya construida (sin tipo ni consulta). */
export function dimensionesDeClave(resto: string): string[] {
  return resto.split(/[@|]/)[0]!.split("+");
}

function esLectura(valor: unknown): valor is LecturaCruda {
  return typeof valor === "object" && valor !== null && Array.isArray((valor as LecturaCruda).filas) && typeof (valor as LecturaCruda).truncado === "boolean";
}

function recordarEnMemo(llave: string, entrada: EntradaMemo): void {
  memo.delete(llave);
  memo.set(llave, entrada);
  while (memo.size > GSC_MEMO_MAX) {
    const primera = memo.keys().next().value;
    if (primera === undefined) break;
    memo.delete(primera);
  }
}

async function marcarUso(db: Database, ids: CacheIds, clave: string, ahora: Date): Promise<void> {
  await db
    .update(gscReportCache)
    .set({ lastUsedAt: ahora })
    .where(and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId), eq(gscReportCache.cacheKey, clave)));
}

/**
 * Devuelve la lectura de la caché si está vigente; si no, la pide con `leer`, la guarda y la devuelve. Un solo
 * vuelo por (espacio, web, clave): las peticiones simultáneas comparten la misma lectura a Google. Un fallo de la
 * base de datos sale como `ErrorCacheGsc`; un fallo de `leer` sale tal cual.
 */
export async function leerConCache(db: Database, ids: CacheIds, clave: string, leer: () => Promise<LecturaCruda>, ahora: () => Date = () => new Date()): Promise<LecturaCruda> {
  const llave = `${ids.workspaceId}|${ids.siteId}|${clave}`;
  const existente = enVuelo.get(llave);
  if (existente) return existente;
  const tarea = (async () => {
    const t = ahora().getTime();
    const enMemoria = memo.get(llave);
    if (enMemoria && enMemoria.expira > t) {
      if (t - enMemoria.toque >= GSC_CACHE_TOQUE_MS) {
        enMemoria.toque = t;
        await marcarUso(db, ids, clave, ahora()).catch(() => undefined);
      }
      recordarEnMemo(llave, enMemoria);
      return enMemoria.lectura;
    }
    let fila: { payload: unknown; expiresAt: Date; lastUsedAt: Date } | undefined;
    try {
      [fila] = await db
        .select({ payload: gscReportCache.payload, expiresAt: gscReportCache.expiresAt, lastUsedAt: gscReportCache.lastUsedAt })
        .from(gscReportCache)
        .where(and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId), eq(gscReportCache.cacheKey, clave)));
    } catch (error) {
      throw new ErrorCacheGsc(error);
    }
    if (fila && fila.expiresAt.getTime() > t && esLectura(fila.payload)) {
      const lectura = fila.payload;
      let toque = fila.lastUsedAt.getTime();
      if (t - toque >= GSC_CACHE_TOQUE_MS) {
        toque = t;
        await marcarUso(db, ids, clave, ahora()).catch(() => undefined);
      }
      recordarEnMemo(llave, { lectura, expira: fila.expiresAt.getTime(), toque });
      return lectura;
    }
    const lectura = await leer();
    try {
      await guardar(db, ids, clave, lectura, ahora());
    } catch (error) {
      throw new ErrorCacheGsc(error);
    }
    recordarEnMemo(llave, { lectura, expira: t + GSC_CACHE_TTL_MS, toque: t });
    return lectura;
  })().finally(() => enVuelo.delete(llave));
  enVuelo.set(llave, tarea);
  return tarea;
}

/** Lecturas vigentes de la propiedad y el periodo (cualquier dimensión): sirven para comprobar qué consultas conoce la web. */
export async function leerVigentesDelPeriodo(db: Database, ids: CacheIds, prefijo: string, ahora: Date): Promise<{ clave: string; lectura: LecturaCruda }[]> {
  const filas = await db
    .select({ cacheKey: gscReportCache.cacheKey, payload: gscReportCache.payload, expiresAt: gscReportCache.expiresAt })
    .from(gscReportCache)
    .where(and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId), like(gscReportCache.cacheKey, `${prefijo}%`)));
  return filas.filter((f) => f.expiresAt.getTime() > ahora.getTime() && esLectura(f.payload)).map((f) => ({ clave: f.cacheKey, lectura: f.payload as LecturaCruda }));
}

async function guardar(db: Database, ids: CacheIds, clave: string, lectura: LecturaCruda, ahora: Date): Promise<void> {
  const valores = { payload: lectura, fetchedAt: ahora, expiresAt: new Date(ahora.getTime() + GSC_CACHE_TTL_MS), lastUsedAt: ahora };
  const donde = and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId));
  await db.transaction(async (tx) => {
    // Cerrojo por web: serializa el recuento del tope y la escritura de entradas nuevas.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`gsc-cache:${ids.workspaceId}:${ids.siteId}`}))`);
    const [existe] = await tx.select({ id: gscReportCache.id }).from(gscReportCache).where(and(donde, eq(gscReportCache.cacheKey, clave)));
    if (!existe) {
      const [{ total } = { total: 0 }] = await tx.select({ total: count() }).from(gscReportCache).where(donde);
      if (total >= GSC_CACHE_MAX_POR_WEB) {
        // Tope alcanzado: primero las caducadas y, entre las vigentes, la menos usada; se reutiliza la fila con la clave y el contenido nuevos.
        const [candidata] = await tx
          .select({ id: gscReportCache.id })
          .from(gscReportCache)
          .where(donde)
          .orderBy(desc(sql`${gscReportCache.expiresAt} < ${ahora.toISOString()}::timestamptz`), asc(gscReportCache.lastUsedAt))
          .limit(1);
        if (candidata) {
          await tx.update(gscReportCache).set({ cacheKey: clave, ...valores }).where(and(donde, eq(gscReportCache.id, candidata.id)));
          return;
        }
      }
    }
    await tx
      .insert(gscReportCache)
      .values({ workspaceId: ids.workspaceId, siteId: ids.siteId, cacheKey: clave, ...valores })
      .onConflictDoUpdate({ target: [gscReportCache.workspaceId, gscReportCache.siteId, gscReportCache.cacheKey], set: valores });
  });
}

/**
 * Poda de entradas caducadas: solo la hace el trabajador (el rol web no puede borrar). Corre dentro del trabajo
 * `informes-purgar`, programado a diario a las 03:30 de Madrid (`queue-client.ts`): una fila caducada vive como mucho un
 * día más, y el tope de 40 por web se mantiene aunque no se pode porque el rol web sustituye primero las caducadas.
 */
export async function podarCacheGsc(db: Database, ahora: Date = new Date()): Promise<number> {
  const borradas = await db.delete(gscReportCache).where(lt(gscReportCache.expiresAt, ahora)).returning({ id: gscReportCache.id });
  return borradas.length;
}
