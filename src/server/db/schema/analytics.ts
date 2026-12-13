import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { AI_ADVISOR_DAILY_LIMIT_DEFAULT, AI_ADVISOR_DAILY_LIMIT_MAX } from "../../../shared/ai-advisor";
import { DEFAULT_SYNC_HOUR_MADRID, FINDING_SEVERITIES, SYNC_JOB_KINDS, SYNC_JOB_STATUSES, SYNC_REQUEST_KINDS, TAG_CHECK_MODES } from "../../../shared/connection-sources";
import { SEO_DEFAULT_MONTHLY_BUDGET_USD } from "../../../shared/seo";
import { organization, user } from "./auth";
import { site } from "./core";

/**
 * Tablas de la lectura de analíticas: estado de OAuth, ajustes del espacio y el canal y el registro de
 * sincronización. Todas llevan `workspace_id`; las que cuelgan de una web usan clave foránea compuesta
 * `(site_id, workspace_id)`. Las fechas son `timestamptz` (UTC).
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

const FORMATO_SELLADO = "^v[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*:[A-Za-z0-9_-]+$";
const FORMATO_FUENTE = "^[a-z][a-z0-9_]{1,63}$";

/** Estado de un flujo OAuth en curso: de un solo uso y con caducidad. */
export const oauthState = pgTable(
  "oauth_state",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Huella del parámetro `state`; el valor en claro solo existe en el navegador del usuario. */
    stateHash: text("state_hash").notNull().unique("oauth_state_hash_uq"),
    workspaceId: workspaceId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Verificador PKCE cifrado con la clave maestra; nunca en claro. */
    codeVerifierEncrypted: text("code_verifier_encrypted").notNull(),
    returnTo: text("return_to").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    expiresAt: fecha("expires_at").notNull(),
    usedAt: fecha("used_at"),
  },
  (tabla) => [
    index("oauth_state_expires_idx").on(tabla.expiresAt),
    check("oauth_state_verifier_format_ck", sql`${tabla.codeVerifierEncrypted} ~ ${sql.raw(`'${FORMATO_SELLADO}'`)}`),
  ],
);

/** Ajustes por espacio. Sin fila, se usan los valores por defecto. */
export const workspaceSetting = pgTable(
  "workspace_setting",
  {
    workspaceId: workspaceId().primaryKey(),
    /** Hora de la lectura diaria, `HH:MM` en Europe/Madrid; sin 02:00 a 02:59 (cambios de hora). */
    syncHourMadrid: text("sync_hour_madrid").notNull().default(DEFAULT_SYNC_HOUR_MADRID),
    /** Presupuesto mensual de gasto en SEO (USD, mes natural de Madrid). 0 apaga todo gasto. */
    seoMonthlyBudgetUsd: numeric("seo_monthly_budget_usd", { precision: 10, scale: 2 }).notNull().default(String(SEO_DEFAULT_MONTHLY_BUDGET_USD)),
    /** Euros por dólar para mostrar los costes del proveedor en euros (aproximado y fijo, editable en Ajustes). */
    usdEurRate: numeric("usd_eur_rate", { precision: 8, scale: 4 }).notNull().default("0.9200"),
    /** Saldo de DataForSEO en la última comprobación (USD) y cuándo se hizo. */
    dataforseoBalanceUsd: numeric("dataforseo_balance_usd", { precision: 12, scale: 4 }),
    dataforseoBalanceAt: fecha("dataforseo_balance_at"),
    /** Interruptor de los resúmenes por IA del espacio: apagado, ninguna petición al proveedor. */
    aiSummariesEnabled: boolean("ai_summaries_enabled").notNull().default(true),
    /** Superficie de chat del asesor. Se apaga por separado del plan; sin credenciales queda apagada de hecho. */
    aiAdvisorChatEnabled: boolean("ai_advisor_chat_enabled").notNull().default(true),
    /** Superficie de plan a demanda del asesor. */
    aiAdvisorPlanEnabled: boolean("ai_advisor_plan_enabled").notNull().default(true),
    /** Llamadas al proveedor por espacio en las últimas 24 horas. 0 bloquea todo gasto de IA. */
    aiAdvisorDailyLimit: integer("ai_advisor_daily_limit").notNull().default(AI_ADVISOR_DAILY_LIMIT_DEFAULT),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    check("workspace_setting_sync_hour_ck", sql`${tabla.syncHourMadrid} ~ '^(0[013-9]|1[0-9]|2[0-3]):[0-5][0-9]$'`),
    check("workspace_setting_seo_budget_ck", sql`${tabla.seoMonthlyBudgetUsd} >= 0`),
    check("workspace_setting_usd_eur_rate_ck", sql`${tabla.usdEurRate} between 0.1 and 10`),
    check("workspace_setting_ai_limit_ck", sql`${tabla.aiAdvisorDailyLimit} between 0 and ${sql.raw(String(AI_ADVISOR_DAILY_LIMIT_MAX))}`),
  ],
);

/** Canal de la web al trabajador: la web inserta y el trabajador recoge y marca. */
export const syncRequest = pgTable(
  "sync_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    source: text("source").notNull(),
    kind: text("kind").notNull(),
    rangeFrom: date("range_from", { mode: "string" }),
    rangeTo: date("range_to", { mode: "string" }),
    requestedAt: fecha("requested_at").defaultNow().notNull(),
    claimedAt: fecha("claimed_at"),
  },
  (tabla) => [
    foreignKey({
      name: "sync_request_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
    index("sync_request_pending_idx").on(tabla.requestedAt).where(sql`${tabla.claimedAt} is null`),
    check("sync_request_source_ck", sql`${tabla.source} ~ ${sql.raw(`'${FORMATO_FUENTE}'`)}`),
    check("sync_request_kind_ck", enLista(tabla.kind, SYNC_REQUEST_KINDS)),
    check("sync_request_range_ck", sql`${tabla.rangeFrom} is null or ${tabla.rangeTo} is null or ${tabla.rangeFrom} <= ${tabla.rangeTo}`),
  ],
);

/** Registro de cada lectura por web y fuente. `error_detail` va siempre redactado. */
export const syncJob = pgTable(
  "sync_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    source: text("source").notNull(),
    kind: text("kind").notNull(),
    rangeFrom: date("range_from", { mode: "string" }),
    rangeTo: date("range_to", { mode: "string" }),
    status: text("status").notNull().default("pendiente"),
    attempts: integer("attempts").notNull().default(0),
    startedAt: fecha("started_at"),
    finishedAt: fecha("finished_at"),
    rowsWritten: integer("rows_written").notNull().default(0),
    errorCode: text("error_code"),
    errorDetail: text("error_detail"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({
      name: "sync_job_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
    index("sync_job_site_source_idx").on(tabla.workspaceId, tabla.siteId, tabla.source, tabla.createdAt),
    // La foto diaria de Clarity es única por web, fuente y día.
    uniqueIndex("sync_job_foto_dia_uq")
      .on(tabla.siteId, tabla.source, tabla.rangeFrom)
      .where(sql`${tabla.kind} = 'foto'`),
    check("sync_job_source_ck", sql`${tabla.source} ~ ${sql.raw(`'${FORMATO_FUENTE}'`)}`),
    check("sync_job_kind_ck", enLista(tabla.kind, SYNC_JOB_KINDS)),
    check("sync_job_status_ck", enLista(tabla.status, SYNC_JOB_STATUSES)),
    check("sync_job_range_ck", sql`${tabla.rangeFrom} is null or ${tabla.rangeTo} is null or ${tabla.rangeFrom} <= ${tabla.rangeTo}`),
    check("sync_job_attempts_ck", sql`${tabla.attempts} >= 0 and ${tabla.rowsWritten} >= 0`),
  ],
);


const FORMATO_CODIGO = "^[a-z][a-z0-9_]{1,63}$";

/**
 * Hallazgo de la auditoría de un contenedor de GTM. La identidad es `(web, código, elemento)`: la misma
 * regla sobre el mismo elemento es siempre el mismo hallazgo entre lecturas. `element_name` es texto de
 * GTM (dato externo, acotado y sin saltos de línea): nunca se interpola en frases del servidor.
 */
export const gtmFinding = pgTable(
  "gtm_finding",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    code: text("code").notNull(),
    element: text("element").notNull(),
    elementName: text("element_name"),
    /** Qué se comprobó y qué se encontró, en una frase: es lo que se enseña al lado del hallazgo. */
    detalle: text("detalle"),
    severity: text("severity").notNull(),
    firstDetectedAt: fecha("first_detected_at").defaultNow().notNull(),
    lastDetectedAt: fecha("last_detected_at").defaultNow().notNull(),
    resolved: boolean("resolved").notNull().default(false),
    resolvedAt: fecha("resolved_at"),
  },
  (tabla) => [
    foreignKey({ name: "gtm_finding_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    uniqueIndex("gtm_finding_identity_uq").on(tabla.siteId, tabla.code, tabla.element),
    index("gtm_finding_site_open_idx").on(tabla.workspaceId, tabla.siteId, tabla.resolved),
    check("gtm_finding_code_ck", sql`${tabla.code} ~ ${sql.raw(`'${FORMATO_CODIGO}'`)}`),
    check("gtm_finding_severity_ck", enLista(tabla.severity, FINDING_SEVERITIES)),
    check("gtm_finding_element_ck", sql`char_length(${tabla.element}) between 1 and 200`),
    check("gtm_finding_name_ck", sql`${tabla.elementName} is null or (char_length(${tabla.elementName}) <= 200 and ${tabla.elementName} !~ '[\\r\\n]')`),
    check("gtm_finding_detalle_ck", sql`${tabla.detalle} is null or (char_length(${tabla.detalle}) <= 500 and ${tabla.detalle} !~ '[\\r\\n]')`),
  ],
);

/** Resultado de comprobar una página clave: respuesta de la web y etiquetas halladas. */
export const tagCheck = pgTable(
  "tag_check",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    url: text("url").notNull(),
    checkedAt: fecha("checked_at").defaultNow().notNull(),
    httpStatus: integer("http_status"),
    durationMs: integer("duration_ms"),
    /** Hallazgos por etiqueta (GA4, GTM, Clarity): presencia y detalle acotado. */
    findings: jsonb("findings").notNull().default(sql`'[]'::jsonb`),
    mode: text("mode").notNull(),
  },
  (tabla) => [
    foreignKey({ name: "tag_check_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    index("tag_check_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.checkedAt),
    check("tag_check_mode_ck", enLista(tabla.mode, TAG_CHECK_MODES)),
    check("tag_check_url_ck", sql`char_length(${tabla.url}) between 1 and 2048`),
    check("tag_check_numbers_ck", sql`(${tabla.httpStatus} is null or ${tabla.httpStatus} between 100 and 599) and (${tabla.durationMs} is null or ${tabla.durationMs} >= 0)`),
  ],
);

/** Páginas clave de una web que el comprobador revisa (las elige la persona usuaria). */
export const siteKeyPage = pgTable(
  "site_key_page",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    url: text("url").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "site_key_page_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    uniqueIndex("site_key_page_url_uq").on(tabla.siteId, tabla.url),
    check("site_key_page_url_ck", sql`char_length(${tabla.url}) between 1 and 2048`),
  ],
);
