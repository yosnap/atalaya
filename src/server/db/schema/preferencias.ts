import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Preferencias de interfaz de cada usuario (por ejemplo, qué grupos de la barra están plegados). Son datos de la
 * persona, no del espacio: la clave de acceso es siempre el usuario de la sesión y ninguna lectura cruza usuarios.
 */
export const userUiPreference = pgTable(
  "user_ui_preference",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (tabla) => [
    primaryKey({ columns: [tabla.userId, tabla.key] }),
    check("user_ui_preference_key_ck", sql`${tabla.key} ~ '^[a-z][a-z0-9._-]{0,63}$'`),
    check("user_ui_preference_value_ck", sql`pg_column_size(${tabla.value}) <= 2048`),
  ],
);
