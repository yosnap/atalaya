import { boolean, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Tablas de Better Auth (usuario, sesión, cuenta, verificación, organización,
 * miembro y clave de API). Se corresponden con el esquema que genera su CLI, con
 * todas las fechas en `timestamptz` y sin la tabla de invitaciones, que no se usa.
 * La organización es el espacio de trabajo (`workspace_id` en el resto de tablas).
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: fecha("created_at").defaultNow().notNull(),
  updatedAt: fecha("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: fecha("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (tabla) => [index("session_user_id_idx").on(tabla.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: fecha("access_token_expires_at"),
    refreshTokenExpiresAt: fecha("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [index("account_user_id_idx").on(tabla.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: fecha("expires_at").notNull(),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [index("verification_identifier_idx").on(tabla.identifier)],
);

export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: fecha("created_at").notNull(),
  metadata: text("metadata"),
});

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    createdAt: fecha("created_at").notNull(),
  },
  (tabla) => [
    index("member_organization_id_idx").on(tabla.organizationId),
    index("member_user_id_idx").on(tabla.userId),
  ],
);

export const apikey = pgTable(
  "apikey",
  {
    id: text("id").primaryKey(),
    configId: text("config_id").default("default").notNull(),
    name: text("name"),
    start: text("start"),
    referenceId: text("reference_id").notNull(),
    prefix: text("prefix"),
    key: text("key").notNull(),
    refillInterval: integer("refill_interval"),
    refillAmount: integer("refill_amount"),
    lastRefillAt: fecha("last_refill_at"),
    enabled: boolean("enabled").default(true),
    rateLimitEnabled: boolean("rate_limit_enabled").default(true),
    rateLimitTimeWindow: integer("rate_limit_time_window").default(86400000),
    rateLimitMax: integer("rate_limit_max").default(10),
    requestCount: integer("request_count").default(0),
    remaining: integer("remaining"),
    lastRequest: fecha("last_request"),
    expiresAt: fecha("expires_at"),
    createdAt: fecha("created_at").notNull(),
    updatedAt: fecha("updated_at").notNull(),
    permissions: text("permissions"),
    metadata: text("metadata"),
  },
  (tabla) => [
    index("apikey_config_id_idx").on(tabla.configId),
    index("apikey_reference_id_idx").on(tabla.referenceId),
    index("apikey_key_idx").on(tabla.key),
  ],
);
