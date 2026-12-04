import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { MAX_EXTERNAL_REFS, type ExternalRef } from "../../../shared/site-schema";
import { providerAccount } from "./accounts";
import { organization } from "./auth";

/**
 * Tablas del núcleo. Todas llevan `workspace_id` (la organización de Better Auth) y las
 * que cuelgan de una web la referencian con clave foránea compuesta
 * `(site_id, workspace_id)`: la base de datos impide mezclar espacios.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

export { MODULES, type ModuleName } from "../../../shared/modules";
import { MODULES } from "../../../shared/modules";

export const moduleName = pgEnum("module_name", MODULES);

export const CONNECTION_STATUSES = ["pending", "active", "error", "revoked"] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];
export const connectionStatus = pgEnum("connection_status", CONNECTION_STATUSES);

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const site = pgTable(
  "site",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    /** Dominio normalizado (minúsculas, punycode, sin `www.`). */
    domain: text("domain").notNull(),
    externalRefs: jsonb("external_refs").$type<ExternalRef[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    unique("site_workspace_domain_uq").on(tabla.workspaceId, tabla.domain),
    // Destino de las claves foráneas compuestas de las tablas que cuelgan de una web.
    unique("site_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    check(
      "site_external_refs_ck",
      sql`jsonb_typeof(${tabla.externalRefs}) = 'array' and jsonb_array_length(${tabla.externalRefs}) <= ${sql.raw(String(MAX_EXTERNAL_REFS))}`,
    ),
    check("site_domain_ck", sql`${tabla.domain} = lower(${tabla.domain}) and position('.' in ${tabla.domain}) > 0`),
  ],
);

/**
 * Copia indexable de `site.external_refs` que mantiene el repositorio de webs en la
 * misma transacción: su unicidad garantiza que una referencia `(fuente, id)` no se
 * repite dentro de un espacio.
 */
export const siteExternalRef = pgTable(
  "site_external_ref",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    source: text("source").notNull(),
    refId: text("ref_id").notNull(),
  },
  (tabla) => [
    primaryKey({ name: "site_external_ref_pk", columns: [tabla.siteId, tabla.source, tabla.refId] }),
    unique("site_external_ref_workspace_uq").on(tabla.workspaceId, tabla.source, tabla.refId),
    foreignKey({
      name: "site_external_ref_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const connection = pgTable(
  "connection",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    source: text("source").notNull(),
    status: connectionStatus("status").notNull().default("pending"),
    /** `v<versión>:<nonce>:<texto cifrado>:<tag>`; nunca texto en claro. */
    credentialsEncrypted: text("credentials_encrypted"),
    /** Cuenta de proveedor de la que depende (nula en Cloudflare y Clarity, que llevan sus credenciales). */
    providerAccountId: uuid("provider_account_id"),
    /** Recurso concreto de la plataforma (propiedad, contenedor, sitio, zona o proyecto). */
    resourceId: text("resource_id"),
    resourceLabel: text("resource_label"),
    /** Metadatos del recurso sin secretos. */
    resourceMeta: jsonb("resource_meta").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    /** Base del día de las métricas: `ga4:<zona>`, `gsc:PT`, `cf:UTC`, `clarity:UTC` o `ads:<zona>:<moneda>`. */
    dayBasis: text("day_basis"),
    lastOkAt: fecha("last_ok_at"),
    lastErrorCode: text("last_error_code"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    foreignKey({
      name: "connection_provider_account_fk",
      columns: [tabla.providerAccountId, tabla.workspaceId],
      foreignColumns: [providerAccount.id, providerAccount.workspaceId],
    }),
    unique("connection_site_source_uq").on(tabla.siteId, tabla.source),
    check(
      "connection_day_basis_ck",
      sql`${tabla.dayBasis} is null or ${tabla.dayBasis} ~ '^(ga4:[A-Za-z][A-Za-z0-9_+/-]{0,63}|gsc:PT|cf:UTC|clarity:UTC|ads:[A-Za-z][A-Za-z0-9_+/-]{0,63}:[A-Z]{3})$'`,
    ),
    check("connection_resource_meta_ck", sql`jsonb_typeof(${tabla.resourceMeta}) = 'object'`),
    foreignKey({
      name: "connection_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
    index("connection_workspace_site_idx").on(tabla.workspaceId, tabla.siteId),
    check("connection_source_ck", sql`${tabla.source} ~ '^[a-z][a-z0-9_]{1,63}$'`),
    check(
      "connection_credentials_format_ck",
      sql`${tabla.credentialsEncrypted} is null or ${tabla.credentialsEncrypted} ~ '^v[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*:[A-Za-z0-9_-]+$'`,
    ),
  ],
);

export const metricDaily = pgTable(
  "metric_daily",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    module: moduleName("module").notNull(),
    source: text("source").notNull(),
    metric: text("metric").notNull(),
    dimensionKey: text("dimension_key").notNull().default(""),
    dimensionValue: text("dimension_value").notNull().default(""),
    /** Día en UTC, sin hora. */
    date: date("date", { mode: "string" }).notNull(),
    value: numeric("value", { precision: 24, scale: 6, mode: "number" }).notNull(),
    loadedAt: fecha("loaded_at").defaultNow().notNull(),
  },
  (tabla) => [
    primaryKey({
      name: "metric_daily_pk",
      columns: [
        tabla.workspaceId,
        tabla.siteId,
        tabla.module,
        tabla.source,
        tabla.metric,
        tabla.dimensionKey,
        tabla.dimensionValue,
        tabla.date,
      ],
    }),
    foreignKey({
      name: "metric_daily_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
    index("metric_daily_site_date_idx").on(tabla.workspaceId, tabla.siteId, tabla.module, tabla.date),
  ],
);

/** Interruptor de módulo por espacio. Sin fila, el módulo está apagado. */
export const workspaceModule = pgTable(
  "workspace_module",
  {
    workspaceId: workspaceId(),
    module: moduleName("module").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [primaryKey({ name: "workspace_module_pk", columns: [tabla.workspaceId, tabla.module] })],
);

/** Interruptor de módulo por web. Sin fila, el módulo está apagado. */
export const siteModule = pgTable(
  "site_module",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    module: moduleName("module").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    primaryKey({ name: "site_module_pk", columns: [tabla.siteId, tabla.module] }),
    foreignKey({
      name: "site_module_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }).onDelete("cascade"),
  ],
);

/**
 * Contadores de los límites de peticiones, compartidos entre réplicas y persistentes.
 * Una fila por cubo (por ejemplo IP o clave), tamaño de ventana y comienzo de ventana.
 */
export const rateLimitCounter = pgTable(
  "rate_limit_counter",
  {
    bucket: text("bucket").notNull(),
    windowSeconds: integer("window_seconds").notNull(),
    windowStart: fecha("window_start").notNull(),
    hits: integer("hits").notNull().default(0),
  },
  (tabla) => [
    primaryKey({ name: "rate_limit_counter_pk", columns: [tabla.bucket, tabla.windowSeconds, tabla.windowStart] }),
    index("rate_limit_counter_window_idx").on(tabla.windowStart),
  ],
);
