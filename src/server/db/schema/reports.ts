import { sql } from "drizzle-orm";
import { boolean, check, customType, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  BRANDING_LOGO_MAX_BYTES,
  BRANDING_LOGO_MIMES,
  REPORT_DELIVERY_STATUSES,
  REPORT_LINK_REVOKED_REASONS,
  REPORT_PERIODS,
  REPORT_SECTIONS,
  type ReportSchedule,
  type ReportSection,
} from "../../../shared/report-schema";
import { organization } from "./auth";
import { site } from "./core";

/**
 * Tablas del módulo de informes. Todas llevan `workspace_id` y se enlazan con claves foráneas
 * compuestas: la base de datos impide cruzar espacios. Enlaces, códigos y sesiones se guardan solo
 * como hash; el correo del contacto no se guarda nunca (solo su huella HMAC).
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const report = pgTable(
  "report",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    name: text("name").notNull(),
    sections: jsonb("sections").$type<ReportSection[]>().notNull(),
    period: text("period").notNull().default("mes_anterior"),
    schedule: jsonb("schedule").$type<ReportSchedule>().notNull().default(sql`'{"tipo":"ninguna"}'::jsonb`),
    nextSendAt: fecha("next_send_at"),
    aiSummary: boolean("ai_summary").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    unique("report_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    foreignKey({ name: "report_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }),
    index("report_site_idx").on(tabla.workspaceId, tabla.siteId),
    index("report_next_send_idx").on(tabla.nextSendAt).where(sql`${tabla.active} and ${tabla.nextSendAt} is not null`),
    check("report_name_ck", sql`length(${tabla.name}) between 1 and 120`),
    check("report_period_ck", enLista(tabla.period, REPORT_PERIODS)),
    // El número va literal (sql.raw): un CHECK no admite parámetros, y drizzle los convierte en $1.
    check("report_sections_ck", sql`jsonb_typeof(${tabla.sections}) = 'array' and jsonb_array_length(${tabla.sections}) between 1 and ${sql.raw(String(REPORT_SECTIONS.length))}`),
  ],
);

export const reportLink = pgTable(
  "report_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    reportId: uuid("report_id").notNull(),
    /** SHA-256 del token en hexadecimal: el token en claro no se guarda. */
    tokenHash: text("token_hash").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    expiresAt: fecha("expires_at").notNull(),
    revokedAt: fecha("revoked_at"),
    revokedReason: text("revoked_reason"),
  },
  (tabla) => [
    unique("report_link_token_hash_uq").on(tabla.tokenHash),
    unique("report_link_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    // Como mucho un enlace activo por informe.
    uniqueIndex("report_link_active_uq").on(tabla.reportId).where(sql`${tabla.revokedAt} is null`),
    foreignKey({ name: "report_link_report_fk", columns: [tabla.reportId, tabla.workspaceId], foreignColumns: [report.id, report.workspaceId] }),
    check("report_link_reason_ck", sql`${tabla.revokedReason} is null or ${enLista(tabla.revokedReason, REPORT_LINK_REVOKED_REASONS)}`),
    check("report_link_revoked_ck", sql`(${tabla.revokedAt} is null) = (${tabla.revokedReason} is null)`),
  ],
);

export const reportAccessCode = pgTable(
  "report_access_code",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    linkId: uuid("link_id").notNull(),
    /** HMAC del código ligado al enlace. */
    codeHash: text("code_hash").notNull(),
    /** HMAC del correo normalizado del contacto en el momento de pedir el código. */
    recipientHash: text("recipient_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: fecha("expires_at").notNull(),
    consumedAt: fecha("consumed_at"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "report_access_code_link_fk", columns: [tabla.linkId, tabla.workspaceId], foreignColumns: [reportLink.id, reportLink.workspaceId] }),
    index("report_access_code_link_idx").on(tabla.linkId, tabla.createdAt),
    index("report_access_code_expires_idx").on(tabla.expiresAt),
    check("report_access_code_attempts_ck", sql`${tabla.attempts} >= 0`),
  ],
);

export const reportSession = pgTable(
  "report_session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    linkId: uuid("link_id").notNull(),
    /** SHA-256 del valor de la cookie `atalaya_informe`. */
    tokenHash: text("token_hash").notNull(),
    recipientHash: text("recipient_hash").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    expiresAt: fecha("expires_at").notNull(),
    revokedAt: fecha("revoked_at"),
  },
  (tabla) => [
    unique("report_session_token_hash_uq").on(tabla.tokenHash),
    foreignKey({ name: "report_session_link_fk", columns: [tabla.linkId, tabla.workspaceId], foreignColumns: [reportLink.id, reportLink.workspaceId] }),
    index("report_session_link_idx").on(tabla.linkId),
    index("report_session_expires_idx").on(tabla.expiresAt),
  ],
);

export const reportDelivery = pgTable(
  "report_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    reportId: uuid("report_id").notNull(),
    /** Clave del periodo enviado: `2026-11`, `2026-W48` o `2026-12-02`. */
    periodKey: text("period_key").notNull(),
    scheduledFor: fecha("scheduled_for").notNull(),
    status: text("status").notNull().default("pendiente"),
    attempts: integer("attempts").notNull().default(0),
    providerMessageId: text("provider_message_id"),
    errorCode: text("error_code"),
    recipientHash: text("recipient_hash"),
    startedAt: fecha("started_at"),
    sentAt: fecha("sent_at"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    unique("report_delivery_period_uq").on(tabla.reportId, tabla.periodKey),
    foreignKey({ name: "report_delivery_report_fk", columns: [tabla.reportId, tabla.workspaceId], foreignColumns: [report.id, report.workspaceId] }),
    index("report_delivery_workspace_idx").on(tabla.workspaceId, tabla.status),
    check("report_delivery_status_ck", enLista(tabla.status, REPORT_DELIVERY_STATUSES)),
    check("report_delivery_attempts_ck", sql`${tabla.attempts} >= 0`),
  ],
);

/** Última huella conocida del contacto de un informe: si cambia, las sesiones dejan de valer. */
export const reportRecipientState = pgTable(
  "report_recipient_state",
  {
    reportId: uuid("report_id").notNull(),
    workspaceId: workspaceId(),
    recipientHash: text("recipient_hash").notNull(),
    checkedAt: fecha("checked_at").defaultNow().notNull(),
  },
  (tabla) => [
    uniqueIndex("report_recipient_state_report_uq").on(tabla.reportId),
    foreignKey({ name: "report_recipient_state_report_fk", columns: [tabla.reportId, tabla.workspaceId], foreignColumns: [report.id, report.workspaceId] }),
  ],
);

export const reportBranding = pgTable(
  "report_branding",
  {
    workspaceId: text("workspace_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    companyName: text("company_name").notNull(),
    logo: bytea("logo"),
    logoMime: text("logo_mime"),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    check("report_branding_name_ck", sql`length(${tabla.companyName}) between 1 and 80`),
    check("report_branding_logo_ck", sql`(${tabla.logo} is null) = (${tabla.logoMime} is null) and (${tabla.logo} is null or octet_length(${tabla.logo}) <= ${sql.raw(String(BRANDING_LOGO_MAX_BYTES))})`),
    check("report_branding_mime_ck", sql`${tabla.logoMime} is null or ${enLista(tabla.logoMime, BRANDING_LOGO_MIMES)}`),
  ],
);

export const reportAiSummary = pgTable(
  "report_ai_summary",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    reportId: uuid("report_id").notNull(),
    periodKey: text("period_key").notNull(),
    inputHash: text("input_hash").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    text: text("text").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    unique("report_ai_summary_input_uq").on(tabla.reportId, tabla.periodKey, tabla.inputHash),
    foreignKey({ name: "report_ai_summary_report_fk", columns: [tabla.reportId, tabla.workspaceId], foreignColumns: [report.id, report.workspaceId] }),
    index("report_ai_summary_workspace_idx").on(tabla.workspaceId, tabla.createdAt),
    check("report_ai_summary_text_ck", sql`length(${tabla.text}) between 1 and 1500`),
  ],
);

/**
 * Entrega temporal del PDF de un informe: la web pide, el trabajador genera y la web sirve. Los bytes caducan
 * (`expires_at`) y se purgan; nunca es un archivo permanente. Una fila por informe y rango.
 */
export const REPORT_PDF_STATUSES = ["pendiente", "generando", "listo", "fallido"] as const;
export const REPORT_PDF_MAX_BYTES = 10 * 1024 * 1024;

export const reportPdf = pgTable(
  "report_pdf",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    reportId: uuid("report_id").notNull(),
    rangeKey: text("range_key").notNull(),
    status: text("status").notNull().default("pendiente"),
    pdf: bytea("pdf"),
    errorCode: text("error_code"),
    expiresAt: fecha("expires_at").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    unique("report_pdf_range_uq").on(tabla.reportId, tabla.rangeKey),
    foreignKey({ name: "report_pdf_report_fk", columns: [tabla.reportId, tabla.workspaceId], foreignColumns: [report.id, report.workspaceId] }).onDelete("cascade"),
    index("report_pdf_expires_idx").on(tabla.expiresAt),
    index("report_pdf_status_idx").on(tabla.status, tabla.createdAt),
    check("report_pdf_status_ck", sql`${enLista(tabla.status, REPORT_PDF_STATUSES)}`),
    check("report_pdf_bytes_ck", sql`(${tabla.status} = 'listo') = (${tabla.pdf} is not null) and (${tabla.pdf} is null or octet_length(${tabla.pdf}) <= ${sql.raw(String(REPORT_PDF_MAX_BYTES))})`),
  ],
);
