import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  SEO_AUDIT_ACTIVE_STATUSES,
  SEO_AUDIT_DEFAULT_MAX_PAGES,
  SEO_AUDIT_HARD_MAX_PAGES,
  SEO_AUDIT_MODES,
  SEO_AUDIT_STATUSES,
  SEO_COST_KINDS,
  SEO_COST_STATUSES,
  SEO_DEVICES,
  SEO_FEATURES,
  SEO_ISSUE_SEVERITIES,
  SEO_ISSUE_STATUSES_DB,
  SEO_LLM_ANSWER_MAX_LENGTH,
  SEO_LLM_PROVIDERS,
  SEO_LLM_QUESTION_MAX_LENGTH,
  SEO_LLM_TASK_STATUSES,
  SEO_MAX_LLM_PROVIDERS,
} from "../../../shared/seo";
import {
  ADJUNTOS_EXTENSIONES,
  ADJUNTO_BYTES_MAX,
  ADJUNTO_CARACTERES_MAX,
  AI_ADVISOR_CONTENT_MAX,
  AI_ADVISOR_SURFACES,
  AI_ADVISOR_TITLE_MAX,
  AI_ACTOR_KINDS,
  AI_CALL_STATES,
  AI_MESSAGE_ROLES,
} from "../../../shared/ai-advisor";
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

/** Ajustes SEO por web: auditoría a demanda o mensual, tope de páginas, renderizado de JavaScript y familias de modelo de GEO. */
export const seoSiteSetting = pgTable(
  "seo_site_setting",
  {
    siteId: uuid("site_id").primaryKey(),
    workspaceId: workspaceId(),
    auditMode: text("audit_mode").notNull().default("demanda"),
    auditMaxPages: integer("audit_max_pages").notNull().default(SEO_AUDIT_DEFAULT_MAX_PAGES),
    /** Ejecutar el JavaScript de la web al rastrear (más caro): apagado por defecto. */
    auditJavascript: boolean("audit_javascript").notNull().default(false),
    /** Familias de modelo de GEO elegidas para esta web (hasta `SEO_MAX_LLM_PROVIDERS`); vacía = GEO sin configurar. */
    llmProviders: jsonb("llm_providers").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_site_setting_site_fk", tabla as never),
    check("seo_site_setting_mode_ck", enLista(tabla.auditMode, SEO_AUDIT_MODES)),
    check("seo_site_setting_pages_ck", sql`${tabla.auditMaxPages} between 1 and ${sql.raw(String(SEO_AUDIT_HARD_MAX_PAGES))}`),
    check(
      "seo_site_setting_llm_providers_ck",
      sql`jsonb_typeof(${tabla.llmProviders}) = 'array'
          and jsonb_array_length(${tabla.llmProviders}) <= ${sql.raw(String(SEO_MAX_LLM_PROVIDERS))}
          and ${tabla.llmProviders} <@ ${sql.raw(`'${JSON.stringify(SEO_LLM_PROVIDERS)}'::jsonb`)}`,
    ),
  ],
);

/** Interruptor de cada función de pago por web. Sin fila, la función está apagada. */
export const seoSiteFeature = pgTable(
  "seo_site_feature",
  {
    siteId: uuid("site_id").notNull(),
    feature: text("feature").notNull(),
    workspaceId: workspaceId(),
    enabled: boolean("enabled").notNull().default(false),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    primaryKey({ name: "seo_site_feature_pk", columns: [tabla.siteId, tabla.feature] }),
    fkWeb("seo_site_feature_site_fk", tabla as never),
    check("seo_site_feature_feature_ck", enLista(tabla.feature, SEO_FEATURES)),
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
    device: text("device").notNull().default("escritorio"),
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
    /** Momento en que el rastreo se lanzó de verdad (task_post). La TTL del rastreo se cuenta desde aquí y no
     *  desde `requestedAt`: una auditoría encolada con el trabajador parado no nace muerta. Null hasta lanzar. */
    crawlingSince: fecha("crawling_since"),
    finishedAt: fecha("finished_at"),
    errorCode: text("error_code"),
    /** Marcas de truncado del detalle de enlaces e imágenes (topes por auditoría); el detalle se guarda hasta el tope. */
    linksTruncados: boolean("links_truncados").notNull().default(false),
    imagenesTruncadas: boolean("imagenes_truncadas").notNull().default(false),
    aparicionesTruncadas: boolean("apariciones_truncadas").notNull().default(false),
    /** Detalle guardado (páginas, enlaces, imágenes): nulo mientras no se ha ingerido o si se podó. */
    detalleGuardadoAt: fecha("detalle_guardado_at"),
    /** Una de las lecturas de enlaces o imágenes falló: el detalle de esa fuente está incompleto. */
    detalleIncompleto: boolean("detalle_incompleto").notNull().default(false),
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
    /** Quién marcó el problema como resuelto; solo la acción manual lo escribe, la auditoría automática no. */
    resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
    /** Quién ignoró el problema y cuándo; ignorar no se deshace solo por reaparecer en una auditoría. */
    ignoredBy: text("ignored_by").references(() => user.id, { onDelete: "set null" }),
    ignoredAt: fecha("ignored_at"),
  },
  (tabla) => [
    fkWeb("seo_issue_site_fk", tabla as never),
    foreignKey({ name: "seo_issue_first_audit_fk", columns: [tabla.firstSeenAuditId, tabla.workspaceId], foreignColumns: [seoAudit.id, seoAudit.workspaceId] }),
    foreignKey({ name: "seo_issue_last_audit_fk", columns: [tabla.lastSeenAuditId, tabla.workspaceId], foreignColumns: [seoAudit.id, seoAudit.workspaceId] }),
    unique("seo_issue_fingerprint_uq").on(tabla.siteId, tabla.fingerprint),
    index("seo_issue_site_status_idx").on(tabla.workspaceId, tabla.siteId, tabla.status, tabla.severity),
    check("seo_issue_severity_ck", enLista(tabla.severity, SEO_ISSUE_SEVERITIES)),
    check("seo_issue_status_ck", enLista(tabla.status, SEO_ISSUE_STATUSES_DB)),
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

/** Conversación del asesor con IA. `kind` es la superficie: chat o plan. */
export const seoAdvisorThread = pgTable(
  "seo_advisor_thread",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    kind: text("kind").notNull().default("chat"),
    title: text("title").notNull(),
    /** Fijada por el usuario: las fijadas van primero en la barra, sin tocar la fecha de actividad. */
    fijado: boolean("fijado").notNull().default(false),
    createdBy: text("created_by"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_advisor_thread_site_fk", tabla as never),
    unique("seo_advisor_thread_id_ws_uq").on(tabla.id, tabla.workspaceId),
    check("seo_advisor_thread_kind_ck", enLista(tabla.kind, AI_ADVISOR_SURFACES)),
    check("seo_advisor_thread_title_ck", sql`char_length(${tabla.title}) between 1 and ${sql.raw(String(AI_ADVISOR_TITLE_MAX))}`),
    index("seo_advisor_thread_site_ws_idx").on(tabla.workspaceId, tabla.siteId, tabla.updatedAt),
  ],
);

/** Un turno de la conversación. El historial se reinyecta en cada llamada; aquí solo se guarda. */
export const seoAdvisorMessage = pgTable(
  "seo_advisor_message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    threadId: uuid("thread_id").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "seo_advisor_message_thread_fk", columns: [tabla.threadId, tabla.workspaceId], foreignColumns: [seoAdvisorThread.id, seoAdvisorThread.workspaceId] }).onDelete("cascade"),
    check("seo_advisor_message_role_ck", enLista(tabla.role, AI_MESSAGE_ROLES)),
    check("seo_advisor_message_content_ck", sql`char_length(${tabla.content}) between 1 and ${sql.raw(String(AI_ADVISOR_CONTENT_MAX))}`),
    // El par (id, workspace) lo usan los adjuntos como clave foránea compuesta.
    unique("seo_advisor_message_id_ws_uq").on(tabla.id, tabla.workspaceId),
    index("seo_advisor_message_thread_idx").on(tabla.workspaceId, tabla.threadId, tabla.createdAt),
  ],
);

/** Plan congelado: el texto se guarda tal cual, así regenerar deja el anterior y nada se pierde. */
export const seoAdvisorPlan = pgTable(
  "seo_advisor_plan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    threadId: uuid("thread_id").notNull(),
    content: text("content").notNull(),
    generatedBy: text("generated_by"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "seo_advisor_plan_thread_fk", columns: [tabla.threadId, tabla.workspaceId], foreignColumns: [seoAdvisorThread.id, seoAdvisorThread.workspaceId] }).onDelete("cascade"),
    check("seo_advisor_plan_content_ck", sql`char_length(${tabla.content}) between 1 and ${sql.raw(String(AI_ADVISOR_CONTENT_MAX))}`),
    index("seo_advisor_plan_thread_idx").on(tabla.workspaceId, tabla.threadId, tabla.createdAt),
  ],
);

/**
 * Adjunto de texto del chat (CSV, TXT, MD o JSON). El texto extraído se guarda ya truncado y validado: lo que
 * se manda al modelo es esto, nunca el archivo original. `threadId` y `messageId` se rellenan al enviar la
 * pregunta; mientras tanto el adjunto está «pendiente» y se limpia solo a la hora.
 */
export const seoAdvisorAttachment = pgTable(
  "seo_advisor_attachment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    threadId: uuid("thread_id"),
    messageId: uuid("message_id"),
    /** Nombre del archivo, saneado en la subida: sin rutas ni caracteres de control. */
    filename: text("filename").notNull(),
    extension: text("extension").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Texto extraído y validado; nunca contiene `<<<` ni `>>>` (se rechazan en la subida). */
    content: text("content").notNull(),
    /** Si el archivo pasaba de 12 000 caracteres y se truncó: la interfaz lo avisa. */
    truncated: boolean("truncated").notNull().default(false),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "seo_advisor_attachment_thread_fk", columns: [tabla.threadId, tabla.workspaceId], foreignColumns: [seoAdvisorThread.id, seoAdvisorThread.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "seo_advisor_attachment_message_fk", columns: [tabla.messageId, tabla.workspaceId], foreignColumns: [seoAdvisorMessage.id, seoAdvisorMessage.workspaceId] }).onDelete("cascade"),
    check("seo_advisor_attachment_extension_ck", enLista(tabla.extension, ADJUNTOS_EXTENSIONES)),
    check("seo_advisor_attachment_size_ck", sql`${tabla.sizeBytes} between 1 and ${sql.raw(String(ADJUNTO_BYTES_MAX))}`),
    check("seo_advisor_attachment_content_ck", sql`char_length(${tabla.content}) between 1 and ${sql.raw(String(ADJUNTO_CARACTERES_MAX))}`),
    check("seo_advisor_attachment_binding_ck", sql`(${tabla.threadId} is null) = (${tabla.messageId} is null)`),
    index("seo_advisor_attachment_ws_created_idx").on(tabla.workspaceId, tabla.createdAt),
    index("seo_advisor_attachment_thread_idx").on(tabla.workspaceId, tabla.threadId),
  ],
);

/**
 * Cada llamada al proveedor de IA: rastro y contador a la vez. Se reserva antes de llamar (con cerrojo por espacio),
 * y se cierra con los tokens reales. `cancelada` no consume el tope diario.
 */
export const aiCall = pgTable(
  "ai_call",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").references(() => site.id, { onDelete: "set null" }),
    threadId: uuid("thread_id").references(() => seoAdvisorThread.id, { onDelete: "set null" }),
    surface: text("surface").notNull(),
    actorKind: text("actor_kind").notNull(),
    /** Id del usuario o de la clave de API que gasta. No es clave foránea: puede ser cualquiera de los dos. */
    actorId: text("actor_id").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    state: text("state").notNull().default("reservada"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    finishedAt: fecha("finished_at"),
  },
  (tabla) => [
    check("ai_call_surface_ck", enLista(tabla.surface, AI_ADVISOR_SURFACES)),
    check("ai_call_actor_kind_ck", enLista(tabla.actorKind, AI_ACTOR_KINDS)),
    check("ai_call_state_ck", enLista(tabla.state, AI_CALL_STATES)),
    check("ai_call_tokens_ck", sql`(${tabla.inputTokens} is null or ${tabla.inputTokens} >= 0) and (${tabla.outputTokens} is null or ${tabla.outputTokens} >= 0)`),
    index("ai_call_ws_created_idx").on(tabla.workspaceId, tabla.createdAt),
    index("ai_call_thread_idx").on(tabla.threadId),
    // Una sola generación viva por conversación: la segunda pestaña recibe «ya hay una en curso» sin gastar tope.
    uniqueIndex("ai_call_thread_reservada_uq")
      .on(tabla.threadId)
      .where(sql`${tabla.state} = 'reservada' and ${tabla.threadId} is not null`),
  ],
);

// ── Investigación de palabras clave, competidores y GEO ────────────────────────────

/**
 * Filas de investigación de palabras clave a demanda (fase 7). Es un histórico: cada pasada añade filas
 * agrupadas por `run_id` y no se pisan; al superar 500 filas por web se podan las más antiguas al insertar.
 * `run_id` es el id de solicitud generado en servidor y también la referencia de la reserva de gasto.
 */
export const seoKeywordResearch = pgTable(
  "seo_keyword_research",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    runId: uuid("run_id").notNull(),
    /** Palabra semilla que introdujo el usuario (normalizada). */
    seed: text("seed").notNull(),
    keyword: text("keyword").notNull(),
    volume: integer("volume"),
    /** Competencia 0–1 (DataForSEO) o nula. */
    competition: numeric("competition", { precision: 6, scale: 4 }),
    cpc: numeric("cpc", { precision: 10, scale: 4 }),
    /** Endpoint que dio la fila: la investigación conserva la fuente del dato. */
    source: text("source").notNull(),
    researchedAt: fecha("researched_at").defaultNow().notNull(),
    /** Se cumple al promocionar la palabra a seguimiento; nula si no se promocionó. */
    promotedKeywordId: uuid("promoted_keyword_id"),
  },
  (tabla) => [
    fkWeb("seo_keyword_research_site_fk", tabla as never),
    foreignKey({ name: "seo_keyword_research_promoted_fk", columns: [tabla.promotedKeywordId, tabla.workspaceId], foreignColumns: [seoKeyword.id, seoKeyword.workspaceId] }).onDelete("set null"),
    unique("seo_keyword_research_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    index("seo_keyword_research_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.researchedAt),
    index("seo_keyword_research_run_idx").on(tabla.workspaceId, tabla.runId),
    check("seo_keyword_research_seed_ck", sql`char_length(${tabla.seed}) between 1 and 200 and ${tabla.seed} !~ '[\r\n]'`),
    check("seo_keyword_research_keyword_ck", sql`char_length(${tabla.keyword}) between 1 and 200 and ${tabla.keyword} !~ '[\r\n]'`),
    check("seo_keyword_research_metrics_ck", sql`(${tabla.volume} is null or ${tabla.volume} >= 0) and (${tabla.competition} is null or ${tabla.competition} between 0 and 1) and (${tabla.cpc} is null or ${tabla.cpc} >= 0)`),
  ],
);

/** Dominios competidores de una web (hasta 5, impuesto en código). Se desactivan, nunca se borran. */
export const seoCompetitor = pgTable(
  "seo_competitor",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Normalizado: minúsculas, sin `www.` y sin ruta (máximo 253 caracteres). */
    domain: text("domain").notNull(),
    active: boolean("active").notNull().default(true),
    /** Semana (lunes de Madrid) de la última lectura guardada, aunque no trajera filas: distingue «sin datos» de «pendiente». */
    lastReadWeek: date("last_read_week", { mode: "string" }),
    lastReadAt: fecha("last_read_at"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_competitor_site_fk", tabla as never),
    unique("seo_competitor_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    unique("seo_competitor_domain_uq").on(tabla.siteId, tabla.domain),
    index("seo_competitor_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.active),
    check("seo_competitor_domain_ck", sql`${tabla.domain} ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length(${tabla.domain}) <= 253 and ${tabla.domain} !~ '^www\\.'`),
  ],
);

/** Ranking semanal de las palabras mejor posicionadas de un competidor. Reloer la misma semana reemplaza sus filas. */
export const seoCompetitorRanking = pgTable(
  "seo_competitor_ranking",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    competitorId: uuid("competitor_id").notNull(),
    keyword: text("keyword").notNull(),
    /** Posición dentro del top de palabras del competidor (1–100). */
    position: integer("position").notNull(),
    volume: integer("volume"),
    competition: numeric("competition", { precision: 6, scale: 4 }),
    cpc: numeric("cpc", { precision: 10, scale: 4 }),
    keywordDifficulty: integer("keyword_difficulty"),
    /** Lunes de la semana ISO del snapshot (Europe/Madrid). */
    weekStart: date("week_start", { mode: "string" }).notNull(),
    checkedAt: fecha("checked_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_competitor_ranking_site_fk", tabla as never),
    foreignKey({ name: "seo_competitor_ranking_competitor_fk", columns: [tabla.competitorId, tabla.workspaceId], foreignColumns: [seoCompetitor.id, seoCompetitor.workspaceId] }).onDelete("cascade"),
    unique("seo_competitor_ranking_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    index("seo_competitor_ranking_site_week_idx").on(tabla.workspaceId, tabla.siteId, tabla.weekStart),
    unique("seo_competitor_ranking_uq").on(tabla.competitorId, tabla.weekStart, tabla.position),
    check("seo_competitor_ranking_keyword_ck", sql`char_length(${tabla.keyword}) between 1 and 200 and ${tabla.keyword} !~ '[\r\n]'`),
    check("seo_competitor_ranking_position_ck", sql`${tabla.position} between 1 and 100`),
    check("seo_competitor_ranking_metrics_ck", sql`(${tabla.volume} is null or ${tabla.volume} >= 0) and (${tabla.competition} is null or ${tabla.competition} between 0 and 1) and (${tabla.cpc} is null or ${tabla.cpc} >= 0) and (${tabla.keywordDifficulty} is null or ${tabla.keywordDifficulty} between 0 and 100)`),
  ],
);

/** Lectura mensual de backlinks de una web (resumen). Una por web y mes de Madrid; releerla reemplaza la fila. */
export const seoBacklinkSnapshot = pgTable(
  "seo_backlink_snapshot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Primer día del mes natural de Europe/Madrid. */
    month: date("month", { mode: "string" }).notNull(),
    /** Dominio consultado (el de la web en el momento de la lectura). */
    target: text("target").notNull(),
    backlinks: integer("backlinks").notNull(),
    referringDomains: integer("referring_domains").notNull(),
    referringPages: integer("referring_pages"),
    brokenBacklinks: integer("broken_backlinks"),
    /** Autoridad del dominio en la escala de DataForSEO (0–1000). */
    rank: integer("rank"),
    /** Falso si la lista de dominios no se pudo obtener: la pantalla lo dice en vez de mostrar una lista vacía. */
    domainsComplete: boolean("domains_complete").notNull().default(true),
    checkedAt: fecha("checked_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_backlink_snapshot_site_fk", tabla as never),
    unique("seo_backlink_snapshot_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    unique("seo_backlink_snapshot_month_uq").on(tabla.siteId, tabla.month),
    index("seo_backlink_snapshot_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.month),
    check("seo_backlink_snapshot_counts_ck", sql`${tabla.backlinks} >= 0 and ${tabla.referringDomains} >= 0 and (${tabla.referringPages} is null or ${tabla.referringPages} >= 0) and (${tabla.brokenBacklinks} is null or ${tabla.brokenBacklinks} >= 0) and (${tabla.rank} is null or ${tabla.rank} >= 0)`),
    check("seo_backlink_snapshot_target_ck", sql`char_length(${tabla.target}) between 1 and 253`),
  ],
);

/** Dominios que enlazan a la web (los de más autoridad de cada lectura mensual). Cuelgan de su lectura y se borran con ella. */
export const seoBacklinkDomain = pgTable(
  "seo_backlink_domain",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    snapshotId: uuid("snapshot_id").notNull(),
    domain: text("domain").notNull(),
    rank: integer("rank"),
    backlinks: integer("backlinks").notNull(),
    spamScore: integer("spam_score"),
    firstSeen: fecha("first_seen"),
  },
  (tabla) => [
    fkWeb("seo_backlink_domain_site_fk", tabla as never),
    foreignKey({ name: "seo_backlink_domain_snapshot_fk", columns: [tabla.snapshotId, tabla.workspaceId], foreignColumns: [seoBacklinkSnapshot.id, seoBacklinkSnapshot.workspaceId] }).onDelete("cascade"),
    unique("seo_backlink_domain_uq").on(tabla.snapshotId, tabla.domain),
    index("seo_backlink_domain_snapshot_idx").on(tabla.workspaceId, tabla.snapshotId),
    check("seo_backlink_domain_domain_ck", sql`char_length(${tabla.domain}) between 1 and 253 and ${tabla.domain} !~ '[\r\n]'`),
    check("seo_backlink_domain_metrics_ck", sql`${tabla.backlinks} >= 0 and (${tabla.rank} is null or ${tabla.rank} >= 0) and (${tabla.spamScore} is null or ${tabla.spamScore} between 0 and 100)`),
  ],
);

/** Pregunta de GEO. Sembrada desde una palabra seguida o escrita a mano; solo se envía tras confirmarla. */
export const seoLlmQuestion = pgTable(
  "seo_llm_question",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    question: text("question").notNull(),
    /** Palabra seguida de la que se sembró la pregunta, si viene de una siembra. */
    keywordId: uuid("keyword_id"),
    source: text("source").notNull(),
    /** Las sembradas nacen sin confirmar: el usuario las revisa antes del primer envío. */
    confirmada: boolean("confirmada").notNull().default(false),
    confirmedAt: fecha("confirmed_at"),
    /** Última vez que se cambió el texto; las respuestas pedidas antes son de otra redacción. Nulo = nunca editada. */
    questionEditedAt: fecha("question_edited_at"),
    active: boolean("active").notNull().default(true),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    fkWeb("seo_llm_question_site_fk", tabla as never),
    unique("seo_llm_question_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    foreignKey({ name: "seo_llm_question_keyword_fk", columns: [tabla.keywordId, tabla.workspaceId], foreignColumns: [seoKeyword.id, seoKeyword.workspaceId] }).onDelete("set null"),
    unique("seo_llm_question_text_uq").on(tabla.siteId, tabla.question),
    index("seo_llm_question_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.active),
    check("seo_llm_question_text_ck", sql`char_length(${tabla.question}) between 1 and ${sql.raw(String(SEO_LLM_QUESTION_MAX_LENGTH))} and ${tabla.question} !~ '[\r\n]'`),
    check("seo_llm_question_source_ck", enLista(tabla.source, ["siembra", "manual"])),
  ],
);

/**
 * Tarea de GEO: una pregunta × familia de modelo × semana ISO. Flujo asíncrono con el proveedor
 * (`task_post` → `tasks_ready` → `task_get`), igual que las auditorías de la fase 2.
 */
export const seoLlmTask = pgTable(
  "seo_llm_task",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    questionId: uuid("question_id").notNull(),
    provider: text("provider").notNull(),
    /** Modelo concreto dentro de la familia; nulo hasta que el proveedor lo resuelve. */
    model: text("model"),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    /** Id de tarea del proveedor; nulo hasta que `task_post` responde. */
    providerTaskId: text("provider_task_id"),
    status: text("status").notNull().default("pendiente"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    /** Texto de la respuesta, truncado a `SEO_LLM_ANSWER_MAX_LENGTH`. */
    answer: text("answer"),
    errorCode: text("error_code"),
    requestedAt: fecha("requested_at").defaultNow().notNull(),
    /** Momento en que el proveedor aceptó la tarea: el plazo máximo de espera se cuenta desde aquí. */
    sentAt: fecha("sent_at"),
    finishedAt: fecha("finished_at"),
  },
  (tabla) => [
    fkWeb("seo_llm_task_site_fk", tabla as never),
    foreignKey({ name: "seo_llm_task_question_fk", columns: [tabla.questionId, tabla.workspaceId], foreignColumns: [seoLlmQuestion.id, seoLlmQuestion.workspaceId] }).onDelete("cascade"),
    unique("seo_llm_task_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    unique("seo_llm_task_provider_task_uq").on(tabla.providerTaskId),
    unique("seo_llm_task_uq").on(tabla.questionId, tabla.provider, tabla.weekStart),
    index("seo_llm_task_site_week_idx").on(tabla.workspaceId, tabla.siteId, tabla.weekStart, tabla.status),
    check("seo_llm_task_provider_ck", enLista(tabla.provider, SEO_LLM_PROVIDERS)),
    check("seo_llm_task_status_ck", enLista(tabla.status, SEO_LLM_TASK_STATUSES)),
    check("seo_llm_task_answer_ck", sql`${tabla.answer} is null or char_length(${tabla.answer}) <= ${sql.raw(String(SEO_LLM_ANSWER_MAX_LENGTH))}`),
    check("seo_llm_task_model_ck", sql`${tabla.model} is null or char_length(${tabla.model}) <= 100`),
    check("seo_llm_task_cost_ck", sql`${tabla.costUsd} >= 0`),
  ],
);

/**
 * Mención de GEO: si la marca o la web aparece en la respuesta de un modelo, detectada por
 * (pregunta, familia, semana). Un reintento no duplica: el único por la terna lo impide.
 */
export const seoLlmMention = pgTable(
  "seo_llm_mention",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    taskId: uuid("task_id").notNull(),
    questionId: uuid("question_id").notNull(),
    provider: text("provider").notNull(),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    mentioned: boolean("mentioned").notNull(),
    cited: boolean("cited").notNull(),
    /** Posición de la mención dentro de la respuesta (1 = primera); nula si no hay mención. */
    position: integer("position"),
    detectedAt: fecha("detected_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_llm_mention_site_fk", tabla as never),
    foreignKey({ name: "seo_llm_mention_task_fk", columns: [tabla.taskId, tabla.workspaceId], foreignColumns: [seoLlmTask.id, seoLlmTask.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "seo_llm_mention_question_fk", columns: [tabla.questionId, tabla.workspaceId], foreignColumns: [seoLlmQuestion.id, seoLlmQuestion.workspaceId] }).onDelete("cascade"),
    unique("seo_llm_mention_task_uq").on(tabla.taskId),
    unique("seo_llm_mention_uq").on(tabla.questionId, tabla.provider, tabla.weekStart),
    index("seo_llm_mention_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.weekStart),
    check("seo_llm_mention_provider_ck", enLista(tabla.provider, SEO_LLM_PROVIDERS)),
    check("seo_llm_mention_position_ck", sql`${tabla.position} is null or ${tabla.position} >= 1`),
  ],
);

/**
 * Estado de indexación de una URL según la API de inspección de Search Console. Una fila por URL y web: el trabajador
 * la actualiza al inspeccionar; la web solo marca `requested_at` cuando se pide inspeccionar una URL concreta.
 */
export const seoUrlIndexStatus = pgTable(
  "seo_url_index_status",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    url: text("url").notNull(),
    /** Veredicto de Google (`PASS`, `FAIL`, `NEUTRAL`, `PARTIAL`...); `null` si aún no se ha inspeccionado. */
    verdict: text("verdict"),
    /** Estado de cobertura en texto de Google («Submitted and indexed»...). */
    coverageState: text("coverage_state"),
    indexed: boolean("indexed"),
    /** Última vez que la web pidió inspeccionarla; el trabajador la atiende primero y la vacía. */
    requestedAt: fecha("requested_at"),
    inspectedAt: fecha("inspected_at"),
    /** Intentos fallidos seguidos de la petición vigente; al llegar al tope se deja de intentar. */
    attempts: integer("attempts").notNull().default(0),
    /** Último fallo de inspección (texto corto sin datos sensibles); se vacía al inspeccionar con éxito. */
    lastError: text("last_error"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("seo_url_index_status_site_fk", tabla as never),
    uniqueIndex("seo_url_index_status_url_uq").on(tabla.siteId, tabla.url),
    index("seo_url_index_status_site_idx").on(tabla.workspaceId, tabla.siteId),
    check("seo_url_index_status_url_ck", sql`char_length(${tabla.url}) between 1 and 2048`),
    check("seo_url_index_status_texts_ck", sql`(${tabla.verdict} is null or char_length(${tabla.verdict}) <= 50) and (${tabla.coverageState} is null or char_length(${tabla.coverageState}) <= 300)`),
    check("seo_url_index_status_attempts_ck", sql`${tabla.attempts} >= 0 and (${tabla.lastError} is null or char_length(${tabla.lastError}) <= 300)`),
  ],
);
