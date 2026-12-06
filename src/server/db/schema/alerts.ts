import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  AGGREGATIONS,
  ALERT_CODES,
  ALERT_EVENT_STATES,
  ALERT_RULE_KINDS,
  ALERT_RULE_STATES,
  ANNOTATION_KINDS,
  ANNOTATION_STATES,
  GOAL_DIRECTIONS,
  GOAL_PERIODS,
  GOAL_STATES,
  MAX_ANNOTATION_LENGTH,
  THRESHOLD_OPERATORS,
  VARIATION_DIRECTIONS,
} from "../../../shared/alert-schema";
import { organization } from "./auth";
import { site } from "./core";
import { adCampaign } from "./campaigns";
import { AD_PLATFORMS } from "../../../shared/campaigns";

/**
 * Objetivos, reglas de alerta, eventos y anotaciones. Todas llevan `workspace_id` y cuelgan de una web con
 * clave foránea compuesta `(site_id, workspace_id)`. Nada se borra desde la aplicación: se archiva con `state`.
 * Las fechas de instante son `timestamptz` (UTC); los días de métricas y de anotaciones son `date` en UTC.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

const FORMATO_FUENTE = "^[a-z][a-z0-9_]{1,63}$";
const FORMATO_METRICA = "^[a-z][a-z0-9_]{1,63}$";

/** Objetivo de una métrica por periodo (día, semana o mes). Se evalúa al cerrarse el periodo. */
export const goal = pgTable(
  "goal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    source: text("source").notNull(),
    metric: text("metric").notNull(),
    aggregation: text("aggregation").notNull(),
    period: text("period").notNull(),
    direction: text("direction").notNull(),
    target: doublePrecision("target").notNull(),
    state: text("state").notNull().default("activo"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    foreignKey({ name: "goal_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    // Destino de la clave foránea compuesta de la regla de tipo meta.
    unique("goal_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    index("goal_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.state),
    check("goal_source_ck", sql`${tabla.source} ~ ${sql.raw(`'${FORMATO_FUENTE}'`)}`),
    check("goal_metric_ck", sql`${tabla.metric} ~ ${sql.raw(`'${FORMATO_METRICA}'`)}`),
    check("goal_aggregation_ck", enLista(tabla.aggregation, AGGREGATIONS)),
    check("goal_period_ck", enLista(tabla.period, GOAL_PERIODS)),
    check("goal_direction_ck", enLista(tabla.direction, GOAL_DIRECTIONS)),
    check("goal_state_ck", enLista(tabla.state, GOAL_STATES)),
    check("goal_target_ck", sql`${tabla.target} >= 0 and ${tabla.target} < 1e15`),
  ],
);

/**
 * Regla de alerta de una web. `umbral` y `variacion` las crea la persona usuaria; `meta` nace de un objetivo;
 * `fuente_desfasada` y `zona_horaria` son incorporadas (se crean con la web, una por fuente).
 */
export const alertRule = pgTable(
  "alert_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    kind: text("kind").notNull(),
    builtin: boolean("builtin").notNull().default(false),
    state: text("state").notNull().default("activa"),
    source: text("source"),
    metric: text("metric"),
    operator: text("operator"),
    threshold: doublePrecision("threshold"),
    direction: text("direction"),
    percent: doublePrecision("percent"),
    windowDays: integer("window_days"),
    goalId: uuid("goal_id"),
    /** Campaña de anuncios a la que se limita una regla de umbral. */
    campaignId: uuid("campaign_id"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    foreignKey({ name: "alert_rule_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "alert_rule_campaign_fk", columns: [tabla.campaignId, tabla.workspaceId], foreignColumns: [adCampaign.id, adCampaign.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "alert_rule_goal_fk", columns: [tabla.goalId, tabla.workspaceId], foreignColumns: [goal.id, goal.workspaceId] }).onDelete("cascade"),
    // Destino de la clave foránea compuesta de los eventos: un evento solo puede colgar de una regla de su misma web.
    unique("alert_rule_id_scope_uq").on(tabla.id, tabla.workspaceId, tabla.siteId),
    uniqueIndex("alert_rule_builtin_uq").on(tabla.siteId, tabla.kind, tabla.source).where(sql`${tabla.builtin}`),
    uniqueIndex("alert_rule_goal_uq").on(tabla.goalId).where(sql`${tabla.goalId} is not null`),
    index("alert_rule_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.state),
    check("alert_rule_kind_ck", enLista(tabla.kind, ALERT_RULE_KINDS)),
    check("alert_rule_state_ck", enLista(tabla.state, ALERT_RULE_STATES)),
    check("alert_rule_source_ck", sql`${tabla.source} is null or ${tabla.source} ~ ${sql.raw(`'${FORMATO_FUENTE}'`)}`),
    check("alert_rule_metric_ck", sql`${tabla.metric} is null or ${tabla.metric} ~ ${sql.raw(`'${FORMATO_METRICA}'`)}`),
    check("alert_rule_operator_ck", sql`${tabla.operator} is null or ${enLista(tabla.operator, THRESHOLD_OPERATORS)}`),
    check("alert_rule_direction_ck", sql`${tabla.direction} is null or ${enLista(tabla.direction, VARIATION_DIRECTIONS)}`),
    check("alert_rule_numbers_ck", sql`(${tabla.threshold} is null or abs(${tabla.threshold}) < 1e15) and (${tabla.percent} is null or (${tabla.percent} >= 1 and ${tabla.percent} <= 1000)) and (${tabla.windowDays} is null or ${tabla.windowDays} in (7, 28))`),
    // Cada tipo exige sus campos y prohíbe los de los demás.
    check(
      "alert_rule_shape_ck",
      sql`(
        (${tabla.kind} = 'umbral' and not ${tabla.builtin} and ${tabla.source} is not null and ${tabla.metric} is not null and ${tabla.operator} is not null and ${tabla.threshold} is not null
          and ${tabla.direction} is null and ${tabla.percent} is null and ${tabla.windowDays} is null and ${tabla.goalId} is null)
        or (${tabla.kind} = 'variacion' and not ${tabla.builtin} and ${tabla.source} is not null and ${tabla.metric} is not null and ${tabla.direction} is not null and ${tabla.percent} is not null and ${tabla.windowDays} is not null
          and ${tabla.operator} is null and ${tabla.threshold} is null and ${tabla.goalId} is null and ${tabla.campaignId} is null)
        or (${tabla.kind} = 'meta' and not ${tabla.builtin} and ${tabla.goalId} is not null
          and ${tabla.source} is null and ${tabla.metric} is null and ${tabla.operator} is null and ${tabla.threshold} is null and ${tabla.direction} is null and ${tabla.percent} is null and ${tabla.windowDays} is null and ${tabla.campaignId} is null)
        or (${tabla.kind} in ('fuente_desfasada', 'zona_horaria', 'token_por_caducar') and ${tabla.builtin} and ${tabla.source} is not null
          and ${tabla.metric} is null and ${tabla.operator} is null and ${tabla.threshold} is null and ${tabla.direction} is null and ${tabla.percent} is null and ${tabla.windowDays} is null and ${tabla.goalId} is null and ${tabla.campaignId} is null)
      )`,
    ),
    check("alert_rule_token_ck", sql`${tabla.kind} <> 'token_por_caducar' or ${enLista(tabla.source, AD_PLATFORMS)}`),
    check("alert_rule_campaign_ck", sql`${tabla.campaignId} is null or ${enLista(tabla.source, AD_PLATFORMS)}`),
    check("alert_rule_timezone_ck", sql`${tabla.kind} <> 'zona_horaria' or ${tabla.source} = 'ga4'`),
  ],
);

/**
 * Evento de alerta: una regla pasó de no cumplirse a cumplirse. La clave única `(rule_id, period_evaluated)`
 * hace idempotente la evaluación. `values` lleva números y códigos, nunca texto externo. `seen_at` es lo único
 * que escribe la web.
 */
export const alertEvent = pgTable(
  "alert_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    ruleId: uuid("rule_id").notNull(),
    state: text("state").notNull().default("abierta"),
    code: text("code").notNull(),
    values: jsonb("values").notNull().default(sql`'{}'::jsonb`),
    /** Día (UTC) evaluado, o primer día del periodo del objetivo. */
    periodEvaluated: date("period_evaluated", { mode: "string" }).notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    resolvedAt: fecha("resolved_at"),
    seenAt: fecha("seen_at"),
  },
  (tabla) => [
    foreignKey({ name: "alert_event_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "alert_event_rule_fk", columns: [tabla.ruleId, tabla.workspaceId, tabla.siteId], foreignColumns: [alertRule.id, alertRule.workspaceId, alertRule.siteId] }).onDelete("cascade"),
    unique("alert_event_rule_period_uq").on(tabla.ruleId, tabla.periodEvaluated),
    index("alert_event_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.createdAt),
    index("alert_event_unseen_idx").on(tabla.workspaceId, tabla.siteId).where(sql`${tabla.seenAt} is null`),
    // Sin ver de todo el espacio, de lo más reciente a lo más antiguo (portada de inicio). En ascendente a
    // propósito: Postgres lo recorre al revés y así satisface `order by created_at desc` sin ordenar.
    index("alert_event_unseen_ws_idx").on(tabla.workspaceId, tabla.createdAt).where(sql`${tabla.seenAt} is null`),
    check("alert_event_state_ck", enLista(tabla.state, ALERT_EVENT_STATES)),
    check("alert_event_code_ck", enLista(tabla.code, ALERT_CODES)),
    check("alert_event_values_ck", sql`jsonb_typeof(${tabla.values}) = 'object'`),
    check("alert_event_resolved_ck", sql`(${tabla.state} = 'resuelta') = (${tabla.resolvedAt} is not null)`),
  ],
);

/** Nota fechada sobre una web (un cambio, una campaña, una incidencia). El texto es dato de la persona usuaria. */
export const annotation = pgTable(
  "annotation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Día de la nota en UTC. */
    date: date("date", { mode: "string" }).notNull(),
    text: text("text").notNull(),
    kind: text("kind").notNull().default("manual"),
    state: text("state").notNull().default("activa"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    foreignKey({ name: "annotation_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    index("annotation_site_date_idx").on(tabla.workspaceId, tabla.siteId, tabla.date),
    check("annotation_kind_ck", enLista(tabla.kind, ANNOTATION_KINDS)),
    check("annotation_state_ck", enLista(tabla.state, ANNOTATION_STATES)),
    check("annotation_text_ck", sql`char_length(${tabla.text}) between 1 and ${sql.raw(String(MAX_ANNOTATION_LENGTH))} and ${tabla.text} !~ '[\\r\\n]'`),
  ],
);
