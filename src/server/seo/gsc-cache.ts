import { and, asc, count, eq, lt, sql } from "drizzle-orm";
import type { Database } from "../db";
import { gscReportCache } from "../db/schema";
import type { FilaCruda } from "./gsc-agregacion";

/** Vigencia de una lectura cruda: 12 horas. */
export const GSC_CACHE_TTL_MS = 12 * 3_600_000;
/** Entradas máximas por web; al llegar al tope se sobrescribe la más antigua (el rol web no borra). */
export const GSC_CACHE_MAX_POR_WEB = 40;

export interface LecturaCruda {
  filas: FilaCruda[];
  /** Google devolvió el máximo de filas de una petición: puede faltar cola. */
  truncado: boolean;
}

export interface CacheIds {
  workspaceId: string;
  siteId: string;
}

const enVuelo = new Map<string, Promise<LecturaCruda>>();

/** Clave de la lectura: periodo y dimensiones; nunca filtros, orden ni página (se aplican después). */
export function claveCache(periodo: { from: string; to: string }, dimensiones: readonly string[]): string {
  return `${periodo.from}:${periodo.to}:${dimensiones.length === 0 ? "total" : dimensiones.join("+")}`;
}

function esLectura(valor: unknown): valor is LecturaCruda {
  return typeof valor === "object" && valor !== null && Array.isArray((valor as LecturaCruda).filas) && typeof (valor as LecturaCruda).truncado === "boolean";
}

/**
 * Devuelve la lectura de la caché si está vigente; si no, la pide con `leer`, la guarda y la devuelve. Un solo
 * vuelo por (espacio, web, clave): las peticiones simultáneas comparten la misma lectura a Google.
 */
export async function leerConCache(db: Database, ids: CacheIds, clave: string, leer: () => Promise<LecturaCruda>, ahora: () => Date = () => new Date()): Promise<LecturaCruda> {
  const llave = `${ids.workspaceId}|${ids.siteId}|${clave}`;
  const existente = enVuelo.get(llave);
  if (existente) return existente;
  const tarea = (async () => {
    const [fila] = await db
      .select({ payload: gscReportCache.payload, expiresAt: gscReportCache.expiresAt })
      .from(gscReportCache)
      .where(and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId), eq(gscReportCache.cacheKey, clave)));
    if (fila && fila.expiresAt.getTime() > ahora().getTime() && esLectura(fila.payload)) return fila.payload;
    const lectura = await leer();
    await guardar(db, ids, clave, lectura, ahora());
    return lectura;
  })().finally(() => enVuelo.delete(llave));
  enVuelo.set(llave, tarea);
  return tarea;
}

async function guardar(db: Database, ids: CacheIds, clave: string, lectura: LecturaCruda, ahora: Date): Promise<void> {
  const valores = { payload: lectura, fetchedAt: ahora, expiresAt: new Date(ahora.getTime() + GSC_CACHE_TTL_MS) };
  const donde = and(eq(gscReportCache.workspaceId, ids.workspaceId), eq(gscReportCache.siteId, ids.siteId));
  await db.transaction(async (tx) => {
    // Cerrojo por web: serializa el recuento del tope y la escritura de entradas nuevas.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`gsc-cache:${ids.workspaceId}:${ids.siteId}`}))`);
    const [existe] = await tx.select({ id: gscReportCache.id }).from(gscReportCache).where(and(donde, eq(gscReportCache.cacheKey, clave)));
    if (!existe) {
      const [{ total } = { total: 0 }] = await tx.select({ total: count() }).from(gscReportCache).where(donde);
      if (total >= GSC_CACHE_MAX_POR_WEB) {
        // Tope alcanzado: se reutiliza la fila más antigua con la clave y el contenido nuevos.
        const [antigua] = await tx.select({ id: gscReportCache.id }).from(gscReportCache).where(donde).orderBy(asc(gscReportCache.fetchedAt)).limit(1);
        if (antigua) {
          await tx.update(gscReportCache).set({ cacheKey: clave, ...valores }).where(and(donde, eq(gscReportCache.id, antigua.id)));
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

/** Poda de entradas caducadas: solo la hace el trabajador (el rol web no puede borrar). */
export async function podarCacheGsc(db: Database, ahora: Date = new Date()): Promise<number> {
  const borradas = await db.delete(gscReportCache).where(lt(gscReportCache.expiresAt, ahora)).returning({ id: gscReportCache.id });
  return borradas.length;
}
