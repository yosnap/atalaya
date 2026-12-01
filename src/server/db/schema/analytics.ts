import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { DEFAULT_SYNC_HOUR_MADRID, SYNC_JOB_KINDS, SYNC_JOB_STATUSES, SYNC_REQUEST_KINDS } from "../../../shared/connection-sources";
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
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [check("workspace_setting_sync_hour_ck", sql`${tabla.syncHourMadrid} ~ '^(0[013-9]|1[0-9]|2[0-3]):[0-5][0-9]$'`)],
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

