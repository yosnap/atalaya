import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { site } from "./core";

/**
 * Tablas de Better Auth (usuario, sesión, cuenta, verificación, organización
 * y miembro). Se corresponden con el esquema que genera su CLI, con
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
    // Una persona es miembro una sola vez de cada espacio: invitar, revocar y volver a invitar no acumula filas.
    unique("member_org_user_uq").on(tabla.organizationId, tabla.userId),
  ],
);

/**
 * Acceso de un colaborador a una web concreta, con los permisos que le dio quien le invitó. Revocar es un estado,
 * no un borrado: el acceso se decide aquí, no en `member`, para que revocar corte al instante sin cerrar sesión.
 */
export const siteCollaborator = pgTable(
  "site_collaborator",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Permisos concedidos (`COLLABORATOR_PERMISSIONS`); cerrado por CHECK. */
    permissions: text("permissions").array().notNull(),
    state: text("state").notNull().default("activo"),
    invitedBy: text("invited_by"),
    createdAt: fecha("created_at").defaultNow().notNull(),
    revokedAt: fecha("revoked_at"),
  },
  (tabla) => [
    foreignKey({ name: "site_collaborator_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    unique("site_collaborator_scope_uq").on(tabla.siteId, tabla.userId),
    index("site_collaborator_user_idx").on(tabla.userId, tabla.state),
    check("site_collaborator_permissions_ck", sql`${tabla.permissions} <@ array['asesor','informes','historial']::text[] and array_length(${tabla.permissions}, 1) between 1 and 3`),
    check("site_collaborator_state_ck", sql`${tabla.state} in ('activo','revocado')`),
    check("site_collaborator_revoked_ck", sql`(${tabla.state} = 'revocado') = (${tabla.revokedAt} is not null)`),
  ],
);

/**
 * Invitación a colaborar en una web. El token no se guarda: solo su SHA-256, como en los enlaces de informe.
 * Un solo uso (`accepted_at`) y caducidad corta.
 */
export const collaboratorInvitation = pgTable(
  "collaborator_invitation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    siteId: uuid("site_id").notNull(),
    email: text("email").notNull(),
    permissions: text("permissions").array().notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: fecha("expires_at").notNull(),
    acceptedAt: fecha("accepted_at"),
    revokedAt: fecha("revoked_at"),
    invitedBy: text("invited_by"),
    createdAt: fecha("created_at").defaultNow().notNull(),
  },
  (tabla) => [
    foreignKey({ name: "collaborator_invitation_site_fk", columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade"),
    unique("collaborator_invitation_token_uq").on(tabla.tokenHash),
    index("collaborator_invitation_site_idx").on(tabla.workspaceId, tabla.siteId, tabla.createdAt),
    check("collaborator_invitation_permissions_ck", sql`${tabla.permissions} <@ array['asesor','informes','historial']::text[] and array_length(${tabla.permissions}, 1) between 1 and 3`),
    check("collaborator_invitation_email_ck", sql`${tabla.email} ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'`),
  ],
);
