import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  alertRuleInputSchema,
  alertValuesSchema,
  annotationInputSchema,
  goalInputSchema,
  type AlertCode,
  type AlertRuleState,
  type AlertValues,
} from "../../../shared/alert-schema";
import type { Database } from "../connection";
import { SiteNotFoundError, findPgError } from "../errors";
import { alertEvent, alertRule, annotation, goal } from "../schema/alerts";
import { adAccount, adCampaign } from "../schema/campaigns";
import { site } from "../schema/core";

export type Goal = typeof goal.$inferSelect;
export type AlertRule = typeof alertRule.$inferSelect;
export type AlertEvent = typeof alertEvent.$inferSelect;
export type Annotation = typeof annotation.$inferSelect;

export class AlertItemNotFoundError extends Error {
  constructor() {
    super("El elemento no existe en este espacio.");
    this.name = "AlertItemNotFoundError";
  }
}

export class BuiltinRuleError extends Error {
  constructor() {
    super("Una regla incorporada solo se puede pausar o reactivar.");
    this.name = "BuiltinRuleError";
  }
}

export class ArchivedGoalRuleError extends Error {
  constructor() {
    super("La regla pertenece a un objetivo archivado: reactiva primero el objetivo.");
    this.name = "ArchivedGoalRuleError";
  }
}

/** Las claves foráneas compuestas rechazan una web de otro espacio: se traduce a «la web no existe». */
function translate(error: unknown): never {
  if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
  throw error;
}

export class CampaignRuleError extends Error {
  constructor() {
    super("La campaña no pertenece a la cuenta de anuncios de esta web y plataforma.");
    this.name = "CampaignRuleError";
  }
}

export type ApplyResult = "evento_creado" | "evento_resuelto" | "sin_cambios" | "regla_inactiva";

export function createAlertsRepository(db: Database, workspaceId: string) {
  return {
    goals: {
      /** Crea el objetivo y su regla de tipo meta en una sola transacción. */
      async create(input: unknown): Promise<Goal> {
        const datos = goalInputSchema.parse(input);
        try {
          return await db.transaction(async (tx) => {
            const [creado] = await tx.insert(goal).values({ ...datos, workspaceId }).returning();
            await tx.insert(alertRule).values({ workspaceId, siteId: datos.siteId, kind: "meta", goalId: creado!.id });
            return creado!;
          });
        } catch (error) {
          return translate(error);
        }
      },

      list(siteId: string, opciones: { includeArchived?: boolean } = {}): Promise<Goal[]> {
        return db
          .select()
          .from(goal)
          .where(and(eq(goal.workspaceId, workspaceId), eq(goal.siteId, siteId), opciones.includeArchived ? undefined : eq(goal.state, "activo")))
          .orderBy(asc(goal.createdAt), asc(goal.id));
      },

      /** Archiva o reactiva un objetivo; su regla pasa a archivada o activa con él. Nada se borra. */
      async setState(goalId: string, state: "activo" | "archivado"): Promise<Goal> {
        return db.transaction(async (tx) => {
          const [fila] = await tx.update(goal).set({ state }).where(and(eq(goal.workspaceId, workspaceId), eq(goal.id, goalId))).returning();
          if (!fila) throw new AlertItemNotFoundError();
          await tx
            .update(alertRule)
            .set({ state: state === "activo" ? "activa" : "archivada" })
            .where(
              and(
                eq(alertRule.workspaceId, workspaceId),
                eq(alertRule.goalId, goalId),
                // Al reactivar solo vuelve la regla archivada: una que el usuario pausó sigue pausada.
                state === "activo" ? eq(alertRule.state, "archivada") : undefined,
              ),
            );
          return fila;
        });
      },
    },

    rules: {
      /** Crea una regla de umbral o de variación. Las de meta nacen de un objetivo y las incorporadas, de la web. */
      async create(input: unknown): Promise<AlertRule> {
        const datos = alertRuleInputSchema.parse(input);
        const valores =
          datos.kind === "umbral"
            ? { kind: datos.kind, source: datos.source, metric: datos.metric, operator: datos.operator, threshold: datos.threshold, campaignId: datos.campaignId ?? null }
            : { kind: datos.kind, source: datos.source, metric: datos.metric, direction: datos.direction, percent: datos.percent, windowDays: datos.windowDays };
        if (datos.kind === "umbral" && datos.campaignId) {
          // La campaña debe colgar de la cuenta de anuncios ligada a esta web, en la plataforma de la regla.
          const [campana] = await db
            .select({ id: adCampaign.id })
            .from(adCampaign)
            .innerJoin(adAccount, and(eq(adAccount.id, adCampaign.adAccountId), eq(adAccount.workspaceId, adCampaign.workspaceId)))
            .where(and(eq(adCampaign.workspaceId, workspaceId), eq(adCampaign.id, datos.campaignId), eq(adAccount.siteId, datos.siteId), eq(adAccount.platform, datos.source)));
          if (!campana) throw new CampaignRuleError();
        }
        try {
          const [creada] = await db.insert(alertRule).values({ ...valores, workspaceId, siteId: datos.siteId }).returning();
          return creada!;
        } catch (error) {
          return translate(error);
        }
      },

      /** Crea la regla incorporada `token_por_caducar` de una plataforma de anuncios si la web aún no la tiene. */
      async ensureTokenRule(siteId: string, source: string): Promise<void> {
        try {
          await db
            .insert(alertRule)
            .values({ workspaceId, siteId, kind: "token_por_caducar", source, builtin: true })
            .onConflictDoNothing({ target: [alertRule.siteId, alertRule.kind, alertRule.source], where: sql`${alertRule.builtin}` });
        } catch (error) {
          return translate(error);
        }
      },

      list(siteId: string, opciones: { includeArchived?: boolean } = {}): Promise<AlertRule[]> {
        return db
          .select()
          .from(alertRule)
          .where(and(eq(alertRule.workspaceId, workspaceId), eq(alertRule.siteId, siteId), opciones.includeArchived ? undefined : inArray(alertRule.state, ["activa", "pausada"])))
          .orderBy(asc(alertRule.createdAt), asc(alertRule.id));
      },

      async get(ruleId: string): Promise<AlertRule | undefined> {
        const [fila] = await db.select().from(alertRule).where(and(eq(alertRule.workspaceId, workspaceId), eq(alertRule.id, ruleId)));
        return fila;
      },

      /** Pausa, reactiva o archiva una regla. Una incorporada solo se pausa o se reactiva. */
      async setState(ruleId: string, state: AlertRuleState): Promise<AlertRule> {
        const actual = await this.get(ruleId);
        if (!actual) throw new AlertItemNotFoundError();
        if (actual.builtin && state === "archivada") throw new BuiltinRuleError();
        if (actual.goalId && state !== "archivada") {
          const [objetivo] = await db.select({ state: goal.state }).from(goal).where(and(eq(goal.workspaceId, workspaceId), eq(goal.id, actual.goalId)));
          if (objetivo?.state === "archivado") throw new ArchivedGoalRuleError();
        }
        const [fila] = await db.update(alertRule).set({ state }).where(and(eq(alertRule.workspaceId, workspaceId), eq(alertRule.id, ruleId))).returning();
        return fila!;
      },
    },

    events: {
      list(siteId: string, opciones: { unseenOnly?: boolean; state?: "abierta" | "resuelta"; limit?: number } = {}): Promise<AlertEvent[]> {
        return db
          .select()
          .from(alertEvent)
          .where(
            and(
              eq(alertEvent.workspaceId, workspaceId),
              eq(alertEvent.siteId, siteId),
              opciones.unseenOnly ? isNull(alertEvent.seenAt) : undefined,
              opciones.state ? eq(alertEvent.state, opciones.state) : undefined,
            ),
          )
          .orderBy(desc(alertEvent.createdAt), desc(alertEvent.id))
          .limit(Math.min(opciones.limit ?? 100, 500));
      },

      /** Marca eventos como vistos (lo único que escribe la web). Sin ids, los de la web pasada. */
      async markSeen(siteId: string, ids?: string[]): Promise<number> {
        if (ids && ids.length === 0) return 0;
        const filas = await db
          .update(alertEvent)
          .set({ seenAt: new Date() })
          .where(and(eq(alertEvent.workspaceId, workspaceId), eq(alertEvent.siteId, siteId), isNull(alertEvent.seenAt), ids ? inArray(alertEvent.id, ids) : undefined))
          .returning({ id: alertEvent.id });
        return filas.length;
      },

      /** Alertas abiertas sin ver de todo el espacio, con la web y la fuente de su regla (portada de inicio). */
      async listRecentByWorkspace(limit = 8): Promise<Array<{ id: string; siteId: string; siteName: string; source: string | null; code: string; createdAt: Date }>> {
        const filas = await db
          .select({
            id: alertEvent.id,
            siteId: alertEvent.siteId,
            siteName: site.name,
            source: alertRule.source,
            code: alertEvent.code,
            createdAt: alertEvent.createdAt,
          })
          .from(alertEvent)
          .innerJoin(site, and(eq(site.id, alertEvent.siteId), eq(site.workspaceId, alertEvent.workspaceId)))
          .innerJoin(alertRule, and(eq(alertRule.id, alertEvent.ruleId), eq(alertRule.workspaceId, alertEvent.workspaceId)))
          .where(and(eq(alertEvent.workspaceId, workspaceId), eq(alertEvent.state, "abierta"), isNull(alertEvent.seenAt)))
          .orderBy(desc(alertEvent.createdAt), desc(alertEvent.id))
          .limit(Math.min(limit, 50));
        return filas;
      },

      /**
       * Alertas abiertas sin ver contadas por web (una sola consulta). La suma es el total del espacio: así la
       * portada no necesita dos consultas ni trae filas que no va a pintar.
       */
      async countUnseenBySite(): Promise<Map<string, number>> {
        const filas = await db
          .select({ siteId: alertEvent.siteId, total: sql<number>`count(*)::int` })
          .from(alertEvent)
          .where(and(eq(alertEvent.workspaceId, workspaceId), eq(alertEvent.state, "abierta"), isNull(alertEvent.seenAt)))
          .groupBy(alertEvent.siteId);
        return new Map(filas.map((f) => [f.siteId, f.total]));
      },

      /** Marca como vistas las alertas del espacio (todas las no vistas, o solo las indicadas). */
      async markSeenByWorkspace(ids?: string[]): Promise<number> {
        if (ids && ids.length === 0) return 0;
        const filas = await db
          .update(alertEvent)
          .set({ seenAt: new Date() })
          .where(and(eq(alertEvent.workspaceId, workspaceId), isNull(alertEvent.seenAt), ids ? inArray(alertEvent.id, ids) : undefined))
          .returning({ id: alertEvent.id });
        return filas.length;
      },

      /**
       * Aplica el resultado de evaluar una regla (lo llama el trabajador). Un bloqueo consultivo por regla
       * serializa evaluaciones simultáneas: el trabajador no tiene UPDATE sobre la regla, que `for update`
       * exigiría. Un evento nace solo al pasar de no cumplirse a cumplirse; si deja de cumplirse, se resuelve.
       */
      async apply(
        ruleId: string,
        resultado: { cumple: boolean; period: string; code: AlertCode; values: AlertValues },
      ): Promise<ApplyResult> {
        const values = alertValuesSchema.parse(resultado.values);
        return db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`alert:${ruleId}`}, 0))`);
          const [regla] = await tx.select().from(alertRule).where(and(eq(alertRule.workspaceId, workspaceId), eq(alertRule.id, ruleId)));
          if (!regla || regla.state !== "activa") return "regla_inactiva";
          const [ultimo] = await tx
            .select({ id: alertEvent.id, state: alertEvent.state })
            .from(alertEvent)
            .where(and(eq(alertEvent.workspaceId, workspaceId), eq(alertEvent.ruleId, ruleId)))
            .orderBy(desc(alertEvent.createdAt), desc(alertEvent.id))
            .limit(1);
          const abierto = ultimo?.state === "abierta";
          if (resultado.cumple) {
            if (abierto) return "sin_cambios";
            const creados = await tx
              .insert(alertEvent)
              .values({ workspaceId, siteId: regla.siteId, ruleId, code: resultado.code, values, periodEvaluated: resultado.period })
              .onConflictDoNothing({ target: [alertEvent.ruleId, alertEvent.periodEvaluated] })
              .returning({ id: alertEvent.id });
            return creados.length > 0 ? "evento_creado" : "sin_cambios";
          }
          if (!abierto) return "sin_cambios";
          await tx.update(alertEvent).set({ state: "resuelta", resolvedAt: new Date() }).where(and(eq(alertEvent.workspaceId, workspaceId), eq(alertEvent.ruleId, ruleId), eq(alertEvent.state, "abierta")));
          return "evento_resuelto";
        });
      },
    },

    annotations: {
      async create(input: unknown): Promise<Annotation> {
        const datos = annotationInputSchema.parse(input);
        try {
          const [creada] = await db.insert(annotation).values({ ...datos, workspaceId }).returning();
          return creada!;
        } catch (error) {
          return translate(error);
        }
      },

      list(siteId: string, opciones: { from?: string; to?: string; includeArchived?: boolean } = {}): Promise<Annotation[]> {
        return db
          .select()
          .from(annotation)
          .where(
            and(
              eq(annotation.workspaceId, workspaceId),
              eq(annotation.siteId, siteId),
              opciones.includeArchived ? undefined : eq(annotation.state, "activa"),
              opciones.from ? sql`${annotation.date} >= ${opciones.from}` : undefined,
              opciones.to ? sql`${annotation.date} <= ${opciones.to}` : undefined,
            ),
          )
          .orderBy(asc(annotation.date), asc(annotation.createdAt));
      },

      /** Las anotaciones no se borran: se archivan. */
      async archive(annotationId: string): Promise<Annotation> {
        const [fila] = await db.update(annotation).set({ state: "archivada" }).where(and(eq(annotation.workspaceId, workspaceId), eq(annotation.id, annotationId))).returning();
        if (!fila) throw new AlertItemNotFoundError();
        return fila;
      },
    },
  };
}
