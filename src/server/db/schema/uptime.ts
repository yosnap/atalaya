import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth";
import { site } from "./core";

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const fkWeb = (nombre: string, tabla: { siteId: never; workspaceId: never }) =>
  foreignKey({ name: nombre, columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade");

/** Intervalo de comprobación de Uptime por web, en minutos (5 a 60). Sin fila rige el valor por defecto (10). */
export const uptimeSetting = pgTable(
  "uptime_setting",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    intervalMinutes: integer("interval_minutes").notNull().default(10),
    updatedAt: fecha("updated_at").defaultNow().notNull(),
  },
  (tabla) => [
    primaryKey({ columns: [tabla.workspaceId, tabla.siteId] }),
    fkWeb("uptime_setting_site_fk", tabla as never),
    check("uptime_setting_interval_ck", sql`${tabla.intervalMinutes} between 5 and 60`),
  ],
);

/** Una comprobación de disponibilidad. Se poda a los 90 días. El cuerpo de la respuesta nunca se guarda. */
export const uptimeCheck = pgTable(
  "uptime_check",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    checkedAt: fecha("checked_at").notNull(),
    ok: boolean("ok").notNull(),
    statusCode: integer("status_code"),
    responseMs: integer("response_ms"),
    /** Causa corta del fallo (tiempo agotado, destino privado, estado 5xx...). Sin datos externos sin acotar. */
    error: text("error"),
    /** Segunda comprobación que confirma una racha de fallos antes de abrir un incidente. */
    confirmation: boolean("confirmation").notNull().default(false),
  },
  (tabla) => [
    fkWeb("uptime_check_site_fk", tabla as never),
    index("uptime_check_site_time_idx").on(tabla.workspaceId, tabla.siteId, tabla.checkedAt),
    check("uptime_check_values_ck", sql`(${tabla.statusCode} is null or ${tabla.statusCode} between 100 and 599) and (${tabla.responseMs} is null or ${tabla.responseMs} >= 0) and (${tabla.error} is null or char_length(${tabla.error}) <= 300)`),
  ],
);

/** Incidente de caída: abierto tras la racha de fallos y su confirmación, cerrado con la primera respuesta correcta. */
export const uptimeIncident = pgTable(
  "uptime_incident",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    openedAt: fecha("opened_at").notNull(),
    closedAt: fecha("closed_at"),
    reason: text("reason").notNull(),
  },
  (tabla) => [
    fkWeb("uptime_incident_site_fk", tabla as never),
    index("uptime_incident_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.openedAt),
    // A lo sumo un incidente abierto por web.
    uniqueIndex("uptime_incident_open_uq").on(tabla.workspaceId, tabla.siteId).where(sql`${tabla.closedAt} is null`),
    check("uptime_incident_reason_ck", sql`char_length(${tabla.reason}) between 1 and 300`),
    check("uptime_incident_closed_ck", sql`${tabla.closedAt} is null or ${tabla.closedAt} >= ${tabla.openedAt}`),
  ],
);

/** URL vigilada de Core Web Vitals (hasta 25 activas por web). Se desactiva, no se borra. */
export const cwvWatchedUrl = pgTable(
  "cwv_watched_url",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    url: text("url").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("cwv_watched_url_site_fk", tabla as never),
    uniqueIndex("cwv_watched_url_uq").on(tabla.workspaceId, tabla.siteId, tabla.url),
    // Destino de la clave foránea compuesta de las lecturas.
    unique("cwv_watched_url_id_scope_uq").on(tabla.id, tabla.workspaceId, tabla.siteId),
    check("cwv_watched_url_url_ck", sql`char_length(${tabla.url}) between 8 and 2048 and ${tabla.url} ~ '^https?://'`),
  ],
);

/** Lectura diaria de laboratorio (PageSpeed, móvil) de una URL vigilada. */
export const cwvUrlReading = pgTable(
  "cwv_url_reading",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    watchedUrlId: uuid("watched_url_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    fcpMs: integer("fcp_ms"),
    lcpMs: integer("lcp_ms"),
    cls: numeric("cls", { precision: 8, scale: 4 }),
    ttfbMs: integer("ttfb_ms"),
    tbtMs: integer("tbt_ms"),
    siMs: integer("si_ms"),
    score: integer("score"),
    readAt: fecha("read_at").defaultNow().notNull(),
    /** Peticiones a PageSpeed gastadas hoy en esta página (acertadas o no). */
    attempts: integer("attempts").default(1).notNull(),
    /** Causa corta del último intento fallido; `null` si la lectura se midió. */
    lastError: text("last_error"),
    /** Fallo que no se arregla reintentando (por ejemplo, una URL que PageSpeed rechaza): no se reintenta ese día. */
    permanent: boolean("permanent").default(false).notNull(),
  },
  (tabla) => [
    fkWeb("cwv_url_reading_site_fk", tabla as never),
    foreignKey({ name: "cwv_url_reading_url_fk", columns: [tabla.watchedUrlId, tabla.workspaceId, tabla.siteId], foreignColumns: [cwvWatchedUrl.id, cwvWatchedUrl.workspaceId, cwvWatchedUrl.siteId] }).onDelete("cascade"),
    uniqueIndex("cwv_url_reading_day_uq").on(tabla.watchedUrlId, tabla.day),
    index("cwv_url_reading_site_day_idx").on(tabla.workspaceId, tabla.siteId, tabla.day),
    check("cwv_url_reading_values_ck", sql`(${tabla.score} is null or ${tabla.score} between 0 and 100) and (${tabla.cls} is null or ${tabla.cls} >= 0)`),
  ],
);
