import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth";
import { site } from "./core";

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const fkWeb = (nombre: string, tabla: { siteId: never; workspaceId: never }) =>
  foreignKey({ name: nombre, columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade");

/**
 * Caché de la lectura cruda de Search Console (filas por periodo y dimensiones, antes de filtrar, ordenar y paginar).
 * Caduca a las 12 horas. El rol web no puede borrar: con el tope de entradas alcanzado sustituye la menos usada y
 * el trabajador poda las caducadas.
 */
export const gscReportCache = pgTable(
  "gsc_report_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    /** Clave estable de la lectura: periodo y dimensiones (nunca filtros, orden ni página). */
    cacheKey: text("cache_key").notNull(),
    payload: jsonb("payload").notNull(),
    fetchedAt: fecha("fetched_at").defaultNow().notNull(),
    expiresAt: fecha("expires_at").notNull(),
    /** Último uso de la entrada (lectura o escritura): al llegar al tope se sustituye la menos usada, no la más antigua. */
    lastUsedAt: fecha("last_used_at").defaultNow().notNull(),
  },
  (tabla) => [
    fkWeb("gsc_report_cache_site_fk", tabla as never),
    uniqueIndex("gsc_report_cache_key_uq").on(tabla.workspaceId, tabla.siteId, tabla.cacheKey),
    index("gsc_report_cache_expires_idx").on(tabla.expiresAt),
    check("gsc_report_cache_key_ck", sql`char_length(${tabla.cacheKey}) between 1 and 300`),
    check("gsc_report_cache_expiry_ck", sql`${tabla.expiresAt} > ${tabla.fetchedAt}`),
  ],
);

/**
 * Métricas de DataForSEO de una consulta de Search Console, pedidas solo con «Enriquecer». Caché por (consulta, país):
 * una consulta enriquecida no se vuelve a pagar mientras la fila no caduque.
 */
export const gscQueryEnrichment = pgTable(
  "gsc_query_enrichment",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    keyword: text("keyword").notNull(),
    /** Código de país ISO de dos letras en minúsculas ("es"). */
    country: text("country").notNull(),
    volume: integer("volume"),
    cpc: numeric("cpc", { precision: 10, scale: 4 }),
    keywordDifficulty: integer("keyword_difficulty"),
    competition: numeric("competition", { precision: 6, scale: 4 }),
    intent: text("intent"),
    fetchedAt: fecha("fetched_at").defaultNow().notNull(),
  },
  (tabla) => [
    primaryKey({ columns: [tabla.workspaceId, tabla.siteId, tabla.keyword, tabla.country] }),
    fkWeb("gsc_query_enrichment_site_fk", tabla as never),
    check("gsc_query_enrichment_keyword_ck", sql`char_length(${tabla.keyword}) between 1 and 200 and ${tabla.keyword} !~ '[\r\n]'`),
    check("gsc_query_enrichment_country_ck", sql`${tabla.country} ~ '^[a-z]{2}$'`),
    check("gsc_query_enrichment_metrics_ck", sql`(${tabla.volume} is null or ${tabla.volume} >= 0) and (${tabla.cpc} is null or ${tabla.cpc} >= 0) and (${tabla.keywordDifficulty} is null or ${tabla.keywordDifficulty} between 0 and 100) and (${tabla.competition} is null or ${tabla.competition} between 0 and 1)`),
  ],
);
