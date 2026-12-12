import { and, asc, count, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { cwvUrlReading, cwvWatchedUrl, uptimeCheck, uptimeIncident, uptimeSetting } from "../schema/uptime";
import { seoIssue } from "../schema/seo";
import { siteModule, workspaceModule } from "../schema/core";
import { site } from "../schema/core";
import { CWV_MAX_INTENTOS_DIA, CWV_MAX_URLS, UPTIME_INTERVALO_DEFECTO, UPTIME_RETENCION_DIAS, intervaloUptimeSchema } from "../../../shared/disponibilidad";

export interface UptimeCheckRow {
  id: string;
  checkedAt: Date;
  ok: boolean;
  statusCode: number | null;
  responseMs: number | null;
  error: string | null;
  confirmation: boolean;
}

export interface UptimeIncidentRow {
  id: string;
  openedAt: Date;
  closedAt: Date | null;
  reason: string;
}

export interface WatchedUrlRow {
  id: string;
  url: string;
  active: boolean;
  createdAt: Date;
}

export interface CwvReading {
  watchedUrlId: string;
  day: string;
  fcpMs: number | null;
  lcpMs: number | null;
  cls: number | null;
  ttfbMs: number | null;
  tbtMs: number | null;
  siMs: number | null;
  score: number | null;
}

export interface UptimeBucketRow {
  bucket: Date;
  total: number;
  correctas: number;
  sumaMs: number;
  conMs: number;
}

export class WatchedUrlLimitError extends Error {
  constructor() {
    super(`Solo se pueden vigilar ${CWV_MAX_URLS} páginas por web. Quita alguna antes de añadir otra.`);
  }
}

const columnasCheck = {
  id: uptimeCheck.id,
  checkedAt: uptimeCheck.checkedAt,
  ok: uptimeCheck.ok,
  statusCode: uptimeCheck.statusCode,
  responseMs: uptimeCheck.responseMs,
  error: uptimeCheck.error,
  confirmation: uptimeCheck.confirmation,
};

/** Disponibilidad de una web: ajustes, comprobaciones, incidentes y páginas vigiladas de Core Web Vitals. Todo por espacio y web. */
export function createUptimeRepository(db: Database, workspaceId: string) {
  const delWeb = (siteId: string) => and(eq(uptimeCheck.workspaceId, workspaceId), eq(uptimeCheck.siteId, siteId));
  return {
    async getInterval(siteId: string): Promise<number> {
      const [fila] = await db
        .select({ v: uptimeSetting.intervalMinutes })
        .from(uptimeSetting)
        .where(and(eq(uptimeSetting.workspaceId, workspaceId), eq(uptimeSetting.siteId, siteId)));
      return fila?.v ?? UPTIME_INTERVALO_DEFECTO;
    },

    /** Fija el intervalo (5 a 60 minutos); fuera de rango lanza un error de validación. */
    async setInterval(siteId: string, minutos: number): Promise<number> {
      const valido = intervaloUptimeSchema.parse(minutos);
      await db
        .insert(uptimeSetting)
        .values({ workspaceId, siteId, intervalMinutes: valido })
        .onConflictDoUpdate({ target: [uptimeSetting.workspaceId, uptimeSetting.siteId], set: { intervalMinutes: valido, updatedAt: new Date() } });
      return valido;
    },

    async insertCheck(siteId: string, fila: Omit<UptimeCheckRow, "id">): Promise<void> {
      await db.insert(uptimeCheck).values({ workspaceId, siteId, ...fila });
    },

    /** Últimas comprobaciones, de la más reciente a la más antigua. */
    async recentChecks(siteId: string, limit: number): Promise<UptimeCheckRow[]> {
      return db.select(columnasCheck).from(uptimeCheck).where(delWeb(siteId)).orderBy(desc(uptimeCheck.checkedAt)).limit(limit);
    },

    /**
     * Agrega en SQL las comprobaciones desde una fecha (sin las de confirmación), por hora o por día en UTC. No hay
     * tope de filas: lo reciente nunca se trunca, sea cual sea el volumen.
     */
    async aggregateChecks(siteId: string, desde: Date, paso: "hour" | "day"): Promise<UptimeBucketRow[]> {
      const cubo = sql<Date>`date_trunc(${sql.raw(`'${paso}'`)}, ${uptimeCheck.checkedAt} at time zone 'UTC') at time zone 'UTC'`;
      const filas = await db
        .select({
          bucket: cubo.as("bucket"),
          total: count(),
          correctas: sql<number>`count(*) filter (where ${uptimeCheck.ok})`.mapWith(Number),
          sumaMs: sql<number>`coalesce(sum(${uptimeCheck.responseMs}) filter (where ${uptimeCheck.ok} and ${uptimeCheck.responseMs} is not null), 0)`.mapWith(Number),
          conMs: sql<number>`count(*) filter (where ${uptimeCheck.ok} and ${uptimeCheck.responseMs} is not null)`.mapWith(Number),
        })
        .from(uptimeCheck)
        .where(and(delWeb(siteId), gte(uptimeCheck.checkedAt, desde), eq(uptimeCheck.confirmation, false)))
        .groupBy(sql`bucket`)
        .orderBy(sql`bucket`);
      return filas.map((f) => ({ bucket: new Date(f.bucket), total: Number(f.total), correctas: f.correctas, sumaMs: f.sumaMs, conMs: f.conMs }));
    },

    async openIncident(siteId: string): Promise<UptimeIncidentRow | undefined> {
      const [fila] = await db
        .select({ id: uptimeIncident.id, openedAt: uptimeIncident.openedAt, closedAt: uptimeIncident.closedAt, reason: uptimeIncident.reason })
        .from(uptimeIncident)
        .where(and(eq(uptimeIncident.workspaceId, workspaceId), eq(uptimeIncident.siteId, siteId), isNull(uptimeIncident.closedAt)));
      return fila;
    },

    /** Abre un incidente; si ya hay uno abierto (índice único parcial) no hace nada. */
    async openIncidentRow(siteId: string, openedAt: Date, reason: string): Promise<boolean> {
      const abiertos = await db
        .insert(uptimeIncident)
        .values({ workspaceId, siteId, openedAt, reason: reason.slice(0, 300) })
        .onConflictDoNothing()
        .returning({ id: uptimeIncident.id });
      return abiertos.length > 0;
    },

    async closeIncident(siteId: string, closedAt: Date): Promise<boolean> {
      const cerrados = await db
        .update(uptimeIncident)
        .set({ closedAt })
        .where(and(eq(uptimeIncident.workspaceId, workspaceId), eq(uptimeIncident.siteId, siteId), isNull(uptimeIncident.closedAt)))
        .returning({ id: uptimeIncident.id });
      return cerrados.length > 0;
    },

    async listIncidents(siteId: string, limit = 20): Promise<UptimeIncidentRow[]> {
      return db
        .select({ id: uptimeIncident.id, openedAt: uptimeIncident.openedAt, closedAt: uptimeIncident.closedAt, reason: uptimeIncident.reason })
        .from(uptimeIncident)
        .where(and(eq(uptimeIncident.workspaceId, workspaceId), eq(uptimeIncident.siteId, siteId)))
        .orderBy(desc(uptimeIncident.openedAt))
        .limit(limit);
    },

    async listWatched(siteId: string): Promise<WatchedUrlRow[]> {
      return db
        .select({ id: cwvWatchedUrl.id, url: cwvWatchedUrl.url, active: cwvWatchedUrl.active, createdAt: cwvWatchedUrl.createdAt })
        .from(cwvWatchedUrl)
        .where(and(eq(cwvWatchedUrl.workspaceId, workspaceId), eq(cwvWatchedUrl.siteId, siteId), eq(cwvWatchedUrl.active, true)))
        .orderBy(asc(cwvWatchedUrl.createdAt), asc(cwvWatchedUrl.id));
    },

    /** URLs que el rastreador ya ha visto en problemas de la web (candidatas a vigilar). */
    async crawledUrls(siteId: string, limit = 300): Promise<string[]> {
      const filas = await db
        .selectDistinct({ url: seoIssue.url })
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId)))
        .orderBy(asc(seoIssue.url))
        .limit(limit);
      return filas.map((f) => f.url);
    },

    /** Añade (o reactiva) una página vigilada respetando el tope de activas por web. */
    async addWatched(siteId: string, url: string): Promise<WatchedUrlRow> {
      return db.transaction(async (tx) => {
        // Cerrojo por web para que dos altas simultáneas no superen el tope.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`cwv:${workspaceId}:${siteId}`}, 0))`);
        const [existente] = await tx
          .select({ id: cwvWatchedUrl.id, url: cwvWatchedUrl.url, active: cwvWatchedUrl.active, createdAt: cwvWatchedUrl.createdAt })
          .from(cwvWatchedUrl)
          .where(and(eq(cwvWatchedUrl.workspaceId, workspaceId), eq(cwvWatchedUrl.siteId, siteId), eq(cwvWatchedUrl.url, url)));
        if (existente?.active) return existente;
        const [conteo] = await tx
          .select({ activas: count() })
          .from(cwvWatchedUrl)
          .where(and(eq(cwvWatchedUrl.workspaceId, workspaceId), eq(cwvWatchedUrl.siteId, siteId), eq(cwvWatchedUrl.active, true)));
        if ((conteo?.activas ?? 0) >= CWV_MAX_URLS) throw new WatchedUrlLimitError();
        if (existente) {
          const [r] = await tx.update(cwvWatchedUrl).set({ active: true }).where(eq(cwvWatchedUrl.id, existente.id)).returning({ id: cwvWatchedUrl.id, url: cwvWatchedUrl.url, active: cwvWatchedUrl.active, createdAt: cwvWatchedUrl.createdAt });
          return r!;
        }
        const [nueva] = await tx.insert(cwvWatchedUrl).values({ workspaceId, siteId, url }).returning({ id: cwvWatchedUrl.id, url: cwvWatchedUrl.url, active: cwvWatchedUrl.active, createdAt: cwvWatchedUrl.createdAt });
        return nueva!;
      });
    },

    /** Deja de vigilar una página (se desactiva; las lecturas se conservan). */
    async deactivateWatched(siteId: string, id: string): Promise<boolean> {
      const filas = await db
        .update(cwvWatchedUrl)
        .set({ active: false })
        .where(and(eq(cwvWatchedUrl.workspaceId, workspaceId), eq(cwvWatchedUrl.siteId, siteId), eq(cwvWatchedUrl.id, id), eq(cwvWatchedUrl.active, true)))
        .returning({ id: cwvWatchedUrl.id });
      return filas.length > 0;
    },

    /** Lectura más reciente de cada página vigilada activa. */
    async latestReadings(siteId: string): Promise<CwvReading[]> {
      const filas = await db
        .selectDistinctOn([cwvUrlReading.watchedUrlId], {
          watchedUrlId: cwvUrlReading.watchedUrlId,
          day: cwvUrlReading.day,
          fcpMs: cwvUrlReading.fcpMs,
          lcpMs: cwvUrlReading.lcpMs,
          cls: cwvUrlReading.cls,
          ttfbMs: cwvUrlReading.ttfbMs,
          tbtMs: cwvUrlReading.tbtMs,
          siMs: cwvUrlReading.siMs,
          score: cwvUrlReading.score,
        })
        .from(cwvUrlReading)
        .innerJoin(cwvWatchedUrl, eq(cwvWatchedUrl.id, cwvUrlReading.watchedUrlId))
        .where(and(eq(cwvUrlReading.workspaceId, workspaceId), eq(cwvUrlReading.siteId, siteId), eq(cwvWatchedUrl.active, true), isNull(cwvUrlReading.lastError)))
        .orderBy(cwvUrlReading.watchedUrlId, desc(cwvUrlReading.day));
      return filas.map((f) => ({ ...f, cls: f.cls === null ? null : Number(f.cls) }));
    },

    /** Guarda una lectura medida (cuenta como un intento y limpia el fallo del día). */
    async upsertReading(siteId: string, lectura: CwvReading): Promise<void> {
      const valores = { fcpMs: lectura.fcpMs, lcpMs: lectura.lcpMs, cls: lectura.cls === null ? null : String(lectura.cls), ttfbMs: lectura.ttfbMs, tbtMs: lectura.tbtMs, siMs: lectura.siMs, score: lectura.score, readAt: new Date(), lastError: null, permanent: false };
      await db
        .insert(cwvUrlReading)
        .values({ workspaceId, siteId, watchedUrlId: lectura.watchedUrlId, day: lectura.day, ...valores })
        .onConflictDoUpdate({ target: [cwvUrlReading.watchedUrlId, cwvUrlReading.day], set: { ...valores, attempts: sql`${cwvUrlReading.attempts} + 1` } });
    },

    /** Anota un intento fallido del día. Un fallo permanente deja de reintentarse ese día. */
    async recordReadingFailure(siteId: string, watchedUrlId: string, day: string, error: string, permanent: boolean): Promise<void> {
      const texto = error.slice(0, 200);
      await db
        .insert(cwvUrlReading)
        .values({ workspaceId, siteId, watchedUrlId, day, lastError: texto, permanent })
        .onConflictDoUpdate({
          target: [cwvUrlReading.watchedUrlId, cwvUrlReading.day],
          // Una lectura medida antes no se pisa con un fallo posterior del mismo día.
          set: { attempts: sql`${cwvUrlReading.attempts} + 1`, lastError: sql`case when ${cwvUrlReading.lastError} is null then null else ${texto} end`, permanent: sql`case when ${cwvUrlReading.lastError} is null then false else ${permanent} end` },
        });
    },

    /**
     * Páginas por leer hoy: activas, sin lectura medida, con menos de `CWV_MAX_INTENTOS_DIA` intentos y sin fallo
     * permanente, y solo las que caben en el tope de `CWV_MAX_URLS` peticiones de la web en el día.
     */
    async watchedPendingForDay(siteId: string, day: string): Promise<WatchedUrlRow[]> {
      const filas = await db
        .select({ id: cwvUrlReading.watchedUrlId, attempts: cwvUrlReading.attempts, lastError: cwvUrlReading.lastError, permanent: cwvUrlReading.permanent })
        .from(cwvUrlReading)
        .where(and(eq(cwvUrlReading.workspaceId, workspaceId), eq(cwvUrlReading.siteId, siteId), eq(cwvUrlReading.day, day)));
      const gastadas = filas.reduce((a, f) => a + f.attempts, 0);
      const hoy = new Map(filas.map((f) => [f.id, f]));
      const restantes = Math.max(0, CWV_MAX_URLS - gastadas);
      const pendientes = (await this.listWatched(siteId)).filter((u) => {
        const f = hoy.get(u.id);
        return !f || (f.lastError !== null && !f.permanent && f.attempts < CWV_MAX_INTENTOS_DIA);
      });
      return pendientes.slice(0, restantes);
    },
  };
}

export interface UptimeDue {
  workspaceId: string;
  siteId: string;
  domain: string;
  intervalMinutes: number;
}

/**
 * Lado del trabajador, entre espacios por diseño: webs con el módulo SEO activo (espacio y web) cuya última
 * comprobación es más antigua que su intervalo. Cada una se atiende después con `forWorkspace`.
 */
export async function listUptimeDue(db: Database, ahora: Date, limit = 500): Promise<UptimeDue[]> {
  const filas = await db.execute<{ workspace_id: string; site_id: string; domain: string; interval_minutes: number }>(sql`
    select s.workspace_id, s.id as site_id, s.domain, coalesce(u.interval_minutes, ${UPTIME_INTERVALO_DEFECTO}) as interval_minutes
    from ${site} s
    join ${workspaceModule} wm on wm.workspace_id = s.workspace_id and wm.module = 'seo' and wm.enabled
    join ${siteModule} sm on sm.workspace_id = s.workspace_id and sm.site_id = s.id and sm.module = 'seo' and sm.enabled
    left join ${uptimeSetting} u on u.workspace_id = s.workspace_id and u.site_id = s.id
    where not exists (
      select 1 from ${uptimeCheck} c
      where c.workspace_id = s.workspace_id and c.site_id = s.id and c.confirmation = false
        and c.checked_at > ${ahora}::timestamptz - (coalesce(u.interval_minutes, ${UPTIME_INTERVALO_DEFECTO}) * interval '1 minute') + interval '20 seconds'
    )
    order by s.workspace_id, s.id
    limit ${limit}
  `);
  return filas.rows.map((f) => ({ workspaceId: f.workspace_id, siteId: f.site_id, domain: f.domain, intervalMinutes: Number(f.interval_minutes) }));
}

/** Lado del trabajador: borra las comprobaciones de más de 90 días. Devuelve cuántas. */
export async function podarComprobacionesUptime(db: Database, ahora: Date): Promise<number> {
  const limite = new Date(ahora.getTime() - UPTIME_RETENCION_DIAS * 86_400_000);
  const borradas = await db.delete(uptimeCheck).where(lt(uptimeCheck.checkedAt, limite)).returning({ id: uptimeCheck.id });
  return borradas.length;
}

export interface CwvDue {
  workspaceId: string;
  siteId: string;
}

/** Lado del trabajador: webs con el módulo SEO activo y alguna página vigilada activa sin lectura del día dado. */
export async function listSitesWithWatchedUrls(db: Database, day: string): Promise<CwvDue[]> {
  const filas = await db.execute<{ workspace_id: string; site_id: string }>(sql`
    select distinct w.workspace_id, w.site_id
    from ${cwvWatchedUrl} w
    join ${workspaceModule} wm on wm.workspace_id = w.workspace_id and wm.module = 'seo' and wm.enabled
    join ${siteModule} sm on sm.workspace_id = w.workspace_id and sm.site_id = w.site_id and sm.module = 'seo' and sm.enabled
    where w.active
      and not exists (
        select 1 from ${cwvUrlReading} r
        where r.watched_url_id = w.id and r.day = ${day}::date
          and (r.last_error is null or r.permanent or r.attempts >= ${CWV_MAX_INTENTOS_DIA})
      )
      and (select coalesce(sum(r.attempts), 0) from ${cwvUrlReading} r where r.workspace_id = w.workspace_id and r.site_id = w.site_id and r.day = ${day}::date) < ${CWV_MAX_URLS}
    limit 2000
  `);
  return filas.rows.map((f) => ({ workspaceId: f.workspace_id, siteId: f.site_id }));
}
