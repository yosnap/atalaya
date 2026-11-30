import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { SCOPES } from "../../../shared/scopes";
import { organization, user } from "./auth";

/**
 * Acceso: cierre del registro y claves de API. Las claves pertenecen al espacio de trabajo
 * (la organización), no a un usuario: el espacio se resuelve solo desde la clave.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

/**
 * Fila de arranque que cierra el registro público. Existe como máximo una (`id` fijo): su
 * presencia, no el número de usuarios, marca que el primer alta ya se hizo.
 */
export const REGISTRATION_STATE_ID = "registro";

export const registrationState = pgTable(
  "registration_state",
  {
    id: text("id").primaryKey(),
    firstEmail: text("first_email").notNull(),
    closedAt: fecha("closed_at").defaultNow().notNull(),
  },
  (tabla) => [check("registration_state_id_check", sql`${tabla.id} = ${sql.raw(`'${REGISTRATION_STATE_ID}'`)}`)],
);

const scopeLiterals = sql.raw(SCOPES.map((scope) => `'${scope}'`).join(", "));

export const workspaceApiKey = pgTable(
  "workspace_api_key",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Primeros 8 caracteres de la clave (`atl_` más cuatro), visibles para identificarla. */
    prefix: text("prefix").notNull(),
    /** SHA-256 de la clave completa en hexadecimal. La clave en claro no se guarda nunca. */
    keyHash: text("key_hash").notNull(),
    scopes: text("scopes").array().notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: fecha("created_at").defaultNow().notNull(),
    expiresAt: fecha("expires_at"),
    revokedAt: fecha("revoked_at"),
    lastUsedAt: fecha("last_used_at"),
  },
  (tabla) => [
    uniqueIndex("workspace_api_key_hash_idx").on(tabla.keyHash),
    index("workspace_api_key_workspace_idx").on(tabla.workspaceId),
    check("workspace_api_key_hash_check", sql`${tabla.keyHash} ~ '^[0-9a-f]{64}$'`),
    check("workspace_api_key_prefix_check", sql`char_length(${tabla.prefix}) = 8`),
    check(
      "workspace_api_key_scopes_check",
      sql`cardinality(${tabla.scopes}) > 0 and ${tabla.scopes} <@ array[${scopeLiterals}]::text[]`,
    ),
  ],
);
