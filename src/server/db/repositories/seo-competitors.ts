import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { SEO_MAX_COMPETITORS } from "../../../shared/seo";
import { seoBacklinkDomain, seoBacklinkSnapshot, seoCompetitor, seoCompetitorRanking } from "../schema/seo";

export class CompetidoresLimiteError extends Error {
  constructor() {
    super(`Ya sigues ${SEO_MAX_COMPETITORS} competidores en esta web. Desactiva uno para añadir otro.`);
    this.name = "CompetidoresLimiteError";
  }
}

export interface CompetidorResumen {
  id: string;
  siteId: string;
  domain: string;
  active: boolean;
  createdAt: Date;
  /** Semana (lunes de Madrid) de la última lectura guardada, aunque no trajera filas. */
  lastReadWeek: string | null;
  lastReadAt: Date | null;
}

export interface FilaRankingInput {
  keyword: string;
  position: number;
  volume: number | null;
  competition: number | null;
  cpc: number | null;
  keywordDifficulty: number | null;
}

export interface FilaRanking extends FilaRankingInput {
  competitorId: string;
  weekStart: string;
}

const columnasCompetidor = { id: seoCompetitor.id, siteId: seoCompetitor.siteId, domain: seoCompetitor.domain, active: seoCompetitor.active, createdAt: seoCompetitor.createdAt, lastReadWeek: seoCompetitor.lastReadWeek, lastReadAt: seoCompetitor.lastReadAt };

/**
 * Competidores de una web y su ranking semanal. El rol web da de alta y activa o desactiva; el trabajador
 * reemplaza las filas de una semana. Todo filtra por espacio de trabajo y por web.
 */
export function createSeoCompetitorsRepository(db: Database, workspaceId: string) {
  return {
    async list(siteId: string): Promise<CompetidorResumen[]> {
      return db.select(columnasCompetidor).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId))).orderBy(desc(seoCompetitor.active), asc(seoCompetitor.domain));
    },

    async listActive(siteId: string): Promise<CompetidorResumen[]> {
      return db.select(columnasCompetidor).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.active, true))).orderBy(asc(seoCompetitor.domain));
    },

    /**
     * Añade un competidor (ya normalizado) o reactiva el que se desactivó. Con 5 activos lanza
     * `CompetidoresLimiteError`. Devuelve `duplicado` si ya estaba activo. El recuento y el alta van en una
     * transacción con un cerrojo de la web para que dos altas simultáneas no pasen del tope.
     */
    async add(siteId: string, domain: string): Promise<{ estado: "añadido" | "reactivado" | "duplicado"; competidor: CompetidorResumen }> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo-competidores:${workspaceId}:${siteId}`}))`);
        const [existente] = await tx.select(columnasCompetidor).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.domain, domain))).limit(1);
        if (existente?.active) return { estado: "duplicado" as const, competidor: existente };
        const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.active, true)));
        if (n >= SEO_MAX_COMPETITORS) throw new CompetidoresLimiteError();
        if (existente) {
          const [fila] = await tx.update(seoCompetitor).set({ active: true }).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.id, existente.id))).returning(columnasCompetidor);
          return { estado: "reactivado" as const, competidor: fila! };
        }
        const [fila] = await tx.insert(seoCompetitor).values({ workspaceId, siteId, domain }).returning(columnasCompetidor);
        return { estado: "añadido" as const, competidor: fila! };
      });
    },

    /** Desactiva o reactiva (con el tope) un competidor. Nunca borra: su histórico se conserva. */
    async setActive(siteId: string, id: string, active: boolean): Promise<CompetidorResumen | null> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo-competidores:${workspaceId}:${siteId}`}))`);
        if (active) {
          const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.active, true)));
          const [actual] = await tx.select({ active: seoCompetitor.active }).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.id, id))).limit(1);
          if (actual && !actual.active && n >= SEO_MAX_COMPETITORS) throw new CompetidoresLimiteError();
        }
        const [fila] = await tx.update(seoCompetitor).set({ active }).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.id, id))).returning(columnasCompetidor);
        return fila ?? null;
      });
    },

    /** Reemplaza en una transacción las filas de (competidor, semana): releer la misma semana no duplica. Solo trabajador. */
    async replaceWeek(siteId: string, competitorId: string, weekStart: string, filas: readonly FilaRankingInput[], checkedAt: Date = new Date()): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.delete(seoCompetitorRanking).where(and(eq(seoCompetitorRanking.workspaceId, workspaceId), eq(seoCompetitorRanking.siteId, siteId), eq(seoCompetitorRanking.competitorId, competitorId), eq(seoCompetitorRanking.weekStart, weekStart)));
        // La marca de lectura distingue «leído sin datos» de «pendiente» y evita repetir la semana aunque no haya filas.
        await tx.update(seoCompetitor).set({ lastReadWeek: weekStart, lastReadAt: checkedAt }).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.id, competitorId)));
        if (filas.length === 0) return;
        await tx.insert(seoCompetitorRanking).values(
          filas.map((f) => ({
            workspaceId,
            siteId,
            competitorId,
            weekStart,
            checkedAt,
            keyword: f.keyword,
            position: f.position,
            volume: f.volume,
            competition: f.competition === null ? null : f.competition.toFixed(4),
            cpc: f.cpc === null ? null : f.cpc.toFixed(4),
            keywordDifficulty: f.keywordDifficulty,
          })),
        );
      });
    },

    /** ¿Ya hay lectura de ese competidor esa semana? */
    async hasWeek(siteId: string, competitorId: string, weekStart: string): Promise<boolean> {
      const [marca] = await db.select({ w: seoCompetitor.lastReadWeek }).from(seoCompetitor).where(and(eq(seoCompetitor.workspaceId, workspaceId), eq(seoCompetitor.siteId, siteId), eq(seoCompetitor.id, competitorId))).limit(1);
      if (marca?.w === weekStart) return true;
      const filas = await db.select({ id: seoCompetitorRanking.id }).from(seoCompetitorRanking).where(and(eq(seoCompetitorRanking.workspaceId, workspaceId), eq(seoCompetitorRanking.siteId, siteId), eq(seoCompetitorRanking.competitorId, competitorId), eq(seoCompetitorRanking.weekStart, weekStart))).limit(1);
      return filas.length > 0;
    },

    /** Última lectura (semana y fecha) de cada competidor de la web. */
    async lastReadings(siteId: string): Promise<Array<{ competitorId: string; weekStart: string; checkedAt: Date; filas: number }>> {
      const filas = await db
        .select({ competitorId: seoCompetitorRanking.competitorId, weekStart: sql<string>`max(${seoCompetitorRanking.weekStart})::text`, checkedAt: sql<Date>`max(${seoCompetitorRanking.checkedAt})`, filas: sql<number>`count(*)::int` })
        .from(seoCompetitorRanking)
        .where(and(eq(seoCompetitorRanking.workspaceId, workspaceId), eq(seoCompetitorRanking.siteId, siteId)))
        .groupBy(seoCompetitorRanking.competitorId, seoCompetitorRanking.weekStart)
        .orderBy(desc(seoCompetitorRanking.weekStart));
      const ultima = new Map<string, { competitorId: string; weekStart: string; checkedAt: Date; filas: number }>();
      for (const f of filas) if (!ultima.has(f.competitorId)) ultima.set(f.competitorId, { ...f, checkedAt: new Date(f.checkedAt) });
      return [...ultima.values()];
    },

    /** Ranking de un competidor en su semana más reciente (opcionalmente una semana concreta), por posición. */
    async latestRanking(siteId: string, competitorId: string, weekStart?: string): Promise<FilaRanking[]> {
      const semana =
        weekStart ??
        (await db.select({ w: sql<string | null>`max(${seoCompetitorRanking.weekStart})::text` }).from(seoCompetitorRanking).where(and(eq(seoCompetitorRanking.workspaceId, workspaceId), eq(seoCompetitorRanking.siteId, siteId), eq(seoCompetitorRanking.competitorId, competitorId))))[0]?.w;
      if (!semana) return [];
      const filas = await db
        .select()
        .from(seoCompetitorRanking)
        .where(and(eq(seoCompetitorRanking.workspaceId, workspaceId), eq(seoCompetitorRanking.siteId, siteId), eq(seoCompetitorRanking.competitorId, competitorId), eq(seoCompetitorRanking.weekStart, semana)))
        .orderBy(asc(seoCompetitorRanking.position));
      return filas.map((f) => ({ competitorId: f.competitorId, weekStart: f.weekStart, keyword: f.keyword, position: f.position, volume: f.volume, competition: f.competition === null ? null : Number(f.competition), cpc: f.cpc === null ? null : Number(f.cpc), keywordDifficulty: f.keywordDifficulty }));
    },
  };
}

export interface SnapshotBacklinks {
  id: string;
  month: string;
  target: string;
  backlinks: number;
  referringDomains: number;
  referringPages: number | null;
  brokenBacklinks: number | null;
  rank: number | null;
  /** Falso si la lista de dominios no se pudo obtener en esa lectura. */
  domainsComplete: boolean;
  checkedAt: Date;
}

export interface DominioReferenteInput {
  domain: string;
  rank: number | null;
  backlinks: number;
  spamScore: number | null;
  firstSeen: Date | null;
}

/** Lecturas mensuales de backlinks: el trabajador escribe y borra, el rol web solo lee. */
export function createSeoBacklinksRepository(db: Database, workspaceId: string) {
  const columnas = { id: seoBacklinkSnapshot.id, month: seoBacklinkSnapshot.month, target: seoBacklinkSnapshot.target, backlinks: seoBacklinkSnapshot.backlinks, referringDomains: seoBacklinkSnapshot.referringDomains, referringPages: seoBacklinkSnapshot.referringPages, brokenBacklinks: seoBacklinkSnapshot.brokenBacklinks, rank: seoBacklinkSnapshot.rank, domainsComplete: seoBacklinkSnapshot.domainsComplete, checkedAt: seoBacklinkSnapshot.checkedAt };
  return {
    /** Reemplaza en una transacción la lectura del mes (sus dominios caen en cascada). */
    async replaceMonth(siteId: string, month: string, target: string, resumen: Omit<SnapshotBacklinks, "id" | "month" | "target" | "checkedAt" | "domainsComplete">, dominios: readonly DominioReferenteInput[], checkedAt: Date = new Date(), dominiosCompletos = true): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.delete(seoBacklinkSnapshot).where(and(eq(seoBacklinkSnapshot.workspaceId, workspaceId), eq(seoBacklinkSnapshot.siteId, siteId), eq(seoBacklinkSnapshot.month, month)));
        const [snap] = await tx.insert(seoBacklinkSnapshot).values({ workspaceId, siteId, month, target, checkedAt, backlinks: resumen.backlinks, referringDomains: resumen.referringDomains, referringPages: resumen.referringPages, brokenBacklinks: resumen.brokenBacklinks, rank: resumen.rank, domainsComplete: dominiosCompletos }).returning({ id: seoBacklinkSnapshot.id });
        if (dominios.length === 0) return;
        await tx.insert(seoBacklinkDomain).values(dominios.map((d) => ({ workspaceId, siteId, snapshotId: snap!.id, domain: d.domain, rank: d.rank, backlinks: d.backlinks, spamScore: d.spamScore, firstSeen: d.firstSeen })));
      });
    },

    async hasMonth(siteId: string, month: string): Promise<boolean> {
      const f = await db.select({ id: seoBacklinkSnapshot.id }).from(seoBacklinkSnapshot).where(and(eq(seoBacklinkSnapshot.workspaceId, workspaceId), eq(seoBacklinkSnapshot.siteId, siteId), eq(seoBacklinkSnapshot.month, month))).limit(1);
      return f.length > 0;
    },

    /** Lecturas de la web, la más reciente primero (hasta `limite`). */
    async history(siteId: string, limite = 12): Promise<SnapshotBacklinks[]> {
      return db.select(columnas).from(seoBacklinkSnapshot).where(and(eq(seoBacklinkSnapshot.workspaceId, workspaceId), eq(seoBacklinkSnapshot.siteId, siteId))).orderBy(desc(seoBacklinkSnapshot.month)).limit(limite);
    },

    /** Dominios de una lectura, de más a menos autoridad. Filtra también por web. */
    async domains(siteId: string, snapshotId: string): Promise<Array<DominioReferenteInput & { id: string }>> {
      return db
        .select({ id: seoBacklinkDomain.id, domain: seoBacklinkDomain.domain, rank: seoBacklinkDomain.rank, backlinks: seoBacklinkDomain.backlinks, spamScore: seoBacklinkDomain.spamScore, firstSeen: seoBacklinkDomain.firstSeen })
        .from(seoBacklinkDomain)
        .where(and(eq(seoBacklinkDomain.workspaceId, workspaceId), eq(seoBacklinkDomain.siteId, siteId), eq(seoBacklinkDomain.snapshotId, snapshotId)))
        .orderBy(sql`${seoBacklinkDomain.rank} desc nulls last`, asc(seoBacklinkDomain.domain));
    },
  };
}
