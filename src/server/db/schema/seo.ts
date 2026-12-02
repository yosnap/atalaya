import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  SEO_AUDIT_ACTIVE_STATUSES,
  SEO_AUDIT_DEFAULT_MAX_PAGES,
  SEO_AUDIT_HARD_MAX_PAGES,
  SEO_AUDIT_MODES,
  SEO_AUDIT_STATUSES,
  SEO_COST_KINDS,
  SEO_COST_STATUSES,
  SEO_DEVICES,
  SEO_ISSUE_SEVERITIES,
  SEO_ISSUE_STATUSES,
} from "../../../shared/seo";
import { organization, user } from "./auth";
import { site } from "./core";

/**
 * Tablas del módulo SEO. Todas llevan `workspace_id` y cuelgan de la web con clave foránea compuesta
 * `(site_id, workspace_id)`: la base de datos impide cruzar espacios. Las fechas son `timestamptz` (UTC);
 * `date` en `seo_rank` es el día de Europe/Madrid.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

const fkWeb = (nombre: string, tabla: { siteId: never; workspaceId: never }) =>
  foreignKey({ name: nombre, columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade");

/** Ajustes SEO por web: auditoría a demanda o mensual, tope de páginas y renderizado de JavaScript. */
export const seoSiteSetting = pgTable(
  "seo_site_setting",
  {
    siteId: uuid("site_id").primaryKey(),
    workspaceId: workspaceId(),
    auditMode: text("audit_mode").notNull().default("demanda"),
    auditMaxPages: integer("audit_max_pages").notNull().default(SEO_AUDIT_DEFAULT_MAX_PAGES),
    /** Ejecutar el JavaScript de la web al rastrear (más caro): apagado por defecto. */
    auditJavascript: boolean("audit_javascript").notNull().default(false),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_site_setting_site_fk", tabla as never),
    check("seo_site_setting_mode_ck", enLista(tabla.auditMode, SEO_AUDIT_MODES)),
    check("seo_site_setting_pages_ck", sql`${tabla.auditMaxPages} between 1 and ${sql.raw(String(SEO_AUDIT_HARD_MAX_PAGES))}`),
  ],
);

/** Palabra clave seguida. Se desactiva (`active = false`), nunca se borra. */
export const seoKeyword = pgTable(
  "seo_keyword",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Normalizada: minúsculas, espacios colapsados, máximo 200 caracteres, sin saltos de línea. */
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull().default(2724),
    languageCode: text("language_code").notNull().default("es"),
    device: text("device").notNull().default("movil"),
    active: boolean("active").notNull().default(true),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_keyword_site_fk", tabla as never),
    unique("seo_keyword_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    unique("seo_keyword_uq").on(tabla.siteId, tabla.keyword, tabla.locationCode, tabla.languageCode, tabla.device),
    index("seo_keyword_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.active),
    check("seo_keyword_text_ck", sql`char_length(${tabla.keyword}) between 1 and 200 and ${tabla.keyword} !~ '[\r\n]'`),
    check("seo_keyword_device_ck", enLista(tabla.device, SEO_DEVICES)),
    check("seo_keyword_language_ck", sql`${tabla.languageCode} ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$'`),
  ],
);

/** Posición de una palabra en un día (Madrid). Una relectura del mismo día reemplaza la fila. */
export const seoRank = pgTable(
  "seo_rank",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    keywordId: uuid("keyword_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    /** Nula si el dominio no aparece en los 20 primeros resultados. */
    position: integer("position"),
    url: text("url"),
    serpFeatures: jsonb("serp_features").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    checkedAt: fecha("checked_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_rank_site_fk", tabla as never),
    foreignKey({ name: "seo_rank_keyword_fk", columns: [tabla.keywordId, tabla.workspaceId], foreignColumns: [seoKeyword.id, seoKeyword.workspaceId] }).onDelete("cascade"),
    unique("seo_rank_keyword_date_uq").on(tabla.keywordId, tabla.date),
    index("seo_rank_site_date_idx").on(tabla.workspaceId, tabla.siteId, tabla.date),
    check("seo_rank_position_ck", sql`${tabla.position} is null or ${tabla.position} between 1 and 100`),
    check("seo_rank_features_ck", sql`jsonb_typeof(${tabla.serpFeatures}) = 'array' and jsonb_array_length(${tabla.serpFeatures}) <= 30`),
    check("seo_rank_url_ck", sql`${tabla.url} is null or char_length(${tabla.url}) <= 2048`),
  ],
);

/** Auditoría de la web con DataForSEO On-Page. Solo una no terminal por web. */
export const seoAudit = pgTable(
  "seo_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    status: text("status").notNull().default("solicitada"),
    /** Nulo hasta que DataForSEO responde. */
    providerTaskId: text("provider_task_id").unique("seo_audit_provider_task_uq"),
    maxPages: integer("max_pages").notNull(),
    /** Si se rastrea ejecutando el JavaScript de la web. */
    javascript: boolean("javascript").notNull().default(false),
    pagesCrawled: integer("pages_crawled").notNull().default(0),
    healthScore: integer("health_score"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    requestedBy: text("requested_by").references(() => user.id, { onDelete: "set null" }),
    requestedAt: fecha("requested_at").defaultNow().notNull(),
    finishedAt: fecha("finished_at"),
    errorCode: text("error_code"),
  },
  (tabla) => [
    fkWeb("seo_audit_site_fk", tabla as never),
    unique("seo_audit_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    // Una sola auditoría en curso por web.
    uniqueIndex("seo_audit_active_uq")
      .on(tabla.siteId)
      .where(sql`${tabla.status} in (${sql.raw(SEO_AUDIT_ACTIVE_STATUSES.map((e) => `'${e}'`).join(", "))})`),
    index("seo_audit_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.requestedAt),
    check("seo_audit_status_ck", enLista(tabla.status, SEO_AUDIT_STATUSES)),
    check("seo_audit_pages_ck", sql`${tabla.maxPages} between 1 and ${sql.raw(String(SEO_AUDIT_HARD_MAX_PAGES))} and ${tabla.pagesCrawled} >= 0`),
    check("seo_audit_health_ck", sql`${tabla.healthScore} is null or ${tabla.healthScore} between 0 and 100`),
    check("seo_audit_cost_ck", sql`${tabla.costUsd} >= 0`),
  ],
);

/** Problema de una web con identificador estable entre auditorías. */
export const seoIssue = pgTable(
  "seo_issue",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** `iss_` más 20 caracteres de base32 del fingerprint. */
    publicId: text("public_id").notNull().unique("seo_issue_public_id_uq"),
    /** SHA-256 en hexadecimal de `site_id | check_code | url normalizada`. */
    fingerprint: text("fingerprint").notNull(),
    checkCode: text("check_code").notNull(),
    severity: text("severity").notNull(),
    url: text("url").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    status: text("status").notNull().default("abierto"),
    firstSeenAuditId: uuid("first_seen_audit_id").notNull(),
    lastSeenAuditId: uuid("last_seen_audit_id").notNull(),
    firstSeenAt: fecha("first_seen_at").defaultNow().notNull(),
    lastSeenAt: fecha("last_seen_at").defaultNow().notNull(),
    resolvedAt: fecha("resolved_at"),
  },
  (tabla) => [
    fkWeb("seo_issue_site_fk", tabla as never),
    foreignKey({ name: "seo_issue_first_audit_fk", columns: [tabla.firstSeenAuditId, tabla.workspaceId], foreignColumns: [seoAudit.id, seoAudit.workspaceId] }),
    foreignKey({ name: "seo_issue_last_audit_fk", columns: [tabla.lastSeenAuditId, tabla.workspaceId], foreignColumns: [seoAudit.id, seoAudit.workspaceId] }),
    unique("seo_issue_fingerprint_uq").on(tabla.siteId, tabla.fingerprint),
    index("seo_issue_site_status_idx").on(tabla.workspaceId, tabla.siteId, tabla.status, tabla.severity),
    check("seo_issue_severity_ck", enLista(tabla.severity, SEO_ISSUE_SEVERITIES)),
    check("seo_issue_status_ck", enLista(tabla.status, SEO_ISSUE_STATUSES)),
    check("seo_issue_public_id_ck", sql`${tabla.publicId} ~ '^iss_[a-z2-7]{20}$'`),
    check("seo_issue_detail_ck", sql`jsonb_typeof(${tabla.detail}) = 'object' and pg_column_size(${tabla.detail}) <= 8192`),
    check("seo_issue_url_ck", sql`char_length(${tabla.url}) <= 2048`),
  ],
);

/** Registro del gasto de DataForSEO por reserva (se completa en el presupuesto del espacio). */
export const seoCostLedger = pgTable(
  "seo_cost_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    kind: text("kind").notNull(),
    /** Id de la auditoría o clave del lote de posiciones. */
    referenceId: text("reference_id").notNull(),
    estimatedUsd: numeric("estimated_usd", { precision: 12, scale: 6 }).notNull(),
    /** Nulo hasta conocer el coste real. */
    actualUsd: numeric("actual_usd", { precision: 12, scale: 6 }),
    status: text("status").notNull().default("reservado"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_cost_ledger_site_fk", tabla as never),
    index("seo_cost_ledger_month_idx").on(tabla.workspaceId, tabla.createdAt),
    // Una sola reserva viva (abierta o confirmada) por referencia: una segunda llamada por la misma auditoría o palabra y día falla en la base.
    uniqueIndex("seo_cost_ledger_ref_live_uq")
      .on(tabla.workspaceId, tabla.referenceId)
      .where(sql`${tabla.status} in ('reservado', 'confirmado')`),
    check("seo_cost_ledger_kind_ck", enLista(tabla.kind, SEO_COST_KINDS)),
    check("seo_cost_ledger_status_ck", enLista(tabla.status, SEO_COST_STATUSES)),
    check("seo_cost_ledger_amount_ck", sql`${tabla.estimatedUsd} >= 0 and (${tabla.actualUsd} is null or ${tabla.actualUsd} >= 0)`),
  ],
);
