import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { PROVIDERS, PROVIDER_ACCOUNT_STATUSES } from "../../../shared/connection-sources";
import { organization, user } from "./auth";

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

/**
 * Cuenta de un proveedor (Google, CRMDev) con credenciales propias, por espacio. Una conexión de
 * web la referencia con clave foránea compuesta que incluye `workspace_id`.
 */
export const providerAccount = pgTable(
  "provider_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    label: text("label").notNull(),
    status: text("status").notNull().default("activa"),
    enabled: boolean("enabled").notNull().default(true),
    /** `v<versión>:<nonce>:<texto cifrado>:<tag>` con contexto de cuenta; nunca texto en claro. */
    credentialsEncrypted: text("credentials_encrypted"),
    scopesGranted: text("scopes_granted").array().notNull().default(sql`'{}'::text[]`),
    accountEmail: text("account_email"),
    /** Identificador estable de la cuenta en el proveedor (usuario del sistema de Meta, por ejemplo). Nulo si no se conoce. */
    externalId: text("external_id"),
    /** Caducidad del token de acceso, en claro para avisar sin descifrar. Nula si el token no caduca. */
    tokenExpiresAt: fecha("token_expires_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: fecha("created_at").defaultNow().notNull(),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    // Destino de la clave foránea compuesta de `connection`.
    unique("provider_account_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    index("provider_account_workspace_idx").on(tabla.workspaceId, tabla.provider),
    uniqueIndex("provider_account_external_uq").on(tabla.workspaceId, tabla.provider, tabla.externalId).where(sql`${tabla.externalId} is not null`),
    check("provider_account_provider_ck", enLista(tabla.provider, PROVIDERS)),
    check("provider_account_status_ck", enLista(tabla.status, PROVIDER_ACCOUNT_STATUSES)),
    check("provider_account_label_ck", sql`length(${tabla.label}) between 1 and 200`),
    check(
      "provider_account_credentials_format_ck",
      sql`${tabla.credentialsEncrypted} is null or ${tabla.credentialsEncrypted} ~ '^v[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*:[A-Za-z0-9_-]+$'`,
    ),
  ],
);

