import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { AUDIT_RESULTS, PENDING_STATES, WRITE_ACTIONS, WRITE_ACTOR_KINDS, WRITE_PLATFORMS } from "../../../shared/writes";
import { organization } from "./auth";
import { adAccount } from "./campaigns";
import { site } from "./core";

/**
 * Tablas de las escrituras con confirmación. Son las únicas que dan fe de un cambio fuera de casa: el cambio
 * previsualizado y el registro de lo ocurrido. Todas llevan `workspace_id` y cuelgan de la web con clave foránea
 * compuesta; nada se borra (caducar es un estado, no un `DELETE`).
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const enLista = (columna: unknown, valores: readonly string[]) => sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

/** Cambio previsualizado, esperando confirmación (o ya aplicado). */
export const pendingAction = pgTable(
  "pending_action",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Cuenta publicitaria sobre la que se escribe. GTM no tiene cuenta: queda nula. */
    adAccountId: uuid("ad_account_id"),
    /** Credencial con la que se habló en el preview: si cambia, no se aplica. */
    providerAccountId: uuid("provider_account_id"),
    connectionId: uuid("connection_id"),
    platform: text("platform").notNull(),
    action: text("action").notNull(),
    /** Id externo del objeto que se cambia (campaña, contenedor o versión). */
    target: text("target").notNull(),
    /** `{ antes, despues, detalle }` con los valores leídos en el preview. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    /** Huella del estado observado: si la plataforma cambió entre preview y apply, no se aplica. */
    snapshotHash: text("snapshot_hash").notNull(),
    state: text("state").notNull().default("pendiente"),
    /** Intentos de apply: una toma en `aplicando` se puede retomar pasado `CLAIM_RECOVERY_MS`. */
    attempts: integer("attempts").notNull().default(0),
    claimedAt: fecha("claimed_at"),
    expiresAt: fecha("expires_at").notNull(),
    usedAt: fecha("used_at"),
    usedBy: text("used_by"),
    createdBy: text("created_by"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "pending_action_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    foreignKey({ name: "pending_action_account_fk", columns: [tabla.adAccountId, tabla.workspaceId], foreignColumns: [adAccount.id, adAccount.workspaceId] }),
    unique("pending_action_id_ws_uq").on(tabla.id, tabla.workspaceId),
    check("pending_action_platform_ck", enLista(tabla.platform, WRITE_PLATFORMS)),
    check("pending_action_action_ck", enLista(tabla.action, WRITE_ACTIONS)),
    check("pending_action_state_ck", enLista(tabla.state, PENDING_STATES)),
    check("pending_action_attempts_ck", sql`${tabla.attempts} >= 0`),
    check("pending_action_target_ck", sql`char_length(${tabla.target}) between 1 and 256`),
    check("pending_action_snapshot_ck", sql`char_length(${tabla.snapshotHash}) between 8 and 128`),
    check("pending_action_payload_ck", sql`jsonb_typeof(${tabla.payload}) = 'object' and pg_column_size(${tabla.payload}) <= 16384`),
    check("pending_action_expires_ck", sql`${tabla.expiresAt} > ${tabla.createdAt}`),
    index("pending_action_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.createdAt),
    index("pending_action_pendientes_idx").on(tabla.workspaceId, tabla.state, tabla.expiresAt),
  ],
);

/** Registro de lo ocurrido: lo pedido, lo observado y quién lo confirmó. No se modifica ni se borra. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    adAccountId: uuid("ad_account_id"),
    platform: text("platform").notNull(),
    action: text("action").notNull(),
    target: text("target").notNull(),
    before: jsonb("before").$type<Record<string, unknown>>().notNull(),
    after: jsonb("after").$type<Record<string, unknown>>().notNull(),
    actorKind: text("actor_kind").notNull(),
    actorId: text("actor_id").notNull(),
    result: text("result").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    pendingActionId: uuid("pending_action_id"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "audit_log_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    check("audit_log_platform_ck", enLista(tabla.platform, WRITE_PLATFORMS)),
    check("audit_log_action_ck", enLista(tabla.action, WRITE_ACTIONS)),
    check("audit_log_actor_kind_ck", enLista(tabla.actorKind, WRITE_ACTOR_KINDS)),
    check("audit_log_result_ck", enLista(tabla.result, AUDIT_RESULTS)),
    check("audit_log_target_ck", sql`char_length(${tabla.target}) between 1 and 256`),
    check("audit_log_payload_ck", sql`jsonb_typeof(${tabla.before}) = 'object' and jsonb_typeof(${tabla.after}) = 'object' and pg_column_size(${tabla.before}) + pg_column_size(${tabla.after}) + pg_column_size(${tabla.detail}) <= 32768`),
    index("audit_log_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.createdAt),
  ],
);
