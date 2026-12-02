import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, numeric, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { AD_ACCOUNT_STATUSES, AD_CAMPAIGN_STATUSES, AD_PLATFORMS, EXTERNAL_NAME_MAX } from "../../../shared/campaigns";
import { providerAccount } from "./accounts";
import { organization } from "./auth";
import { site } from "./core";

/**
 * Tablas del módulo de campañas. Todas las de espacio llevan `workspace_id` y se enlazan con claves
 * foráneas compuestas: la base de datos impide cruzar espacios. Las cuentas y campañas no se borran.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

const enLista = (columna: unknown, valores: readonly string[]) =>
  sql`${columna} in (${sql.raw(valores.map((valor) => `'${valor}'`).join(", "))})`;

/** Cuenta publicitaria de una plataforma. Va a una sola web (`site_id`) y a una sola cuenta por plataforma y web. */
export const adAccount = pgTable(
  "ad_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    providerAccountId: uuid("provider_account_id").notNull(),
    /** Web a la que está ligada; nula mientras solo está descubierta. */
    siteId: uuid("site_id"),
    platform: text("platform").notNull(),
    /** Google: id de cliente sin guiones; Meta: `act_` más número; TikTok: `advertiser_id`. */
    externalId: text("external_id").notNull(),
    /** Solo Google: cuenta de administrador (MCC) desde la que se accede. */
    loginCustomerId: text("login_customer_id"),
    /** Nombre de la cuenta en la plataforma: dato externo acotado. */
    displayName: text("display_name"),
    /** Moneda ISO 4217 de la cuenta: el gasto se guarda siempre en ella. */
    currencyCode: text("currency_code").notNull(),
    /** Zona horaria IANA de la cuenta: sus días son los de esta zona. */
    timeZone: text("time_zone").notNull(),
    status: text("status").notNull().default("activa"),
    discoveredAt: fecha("discovered_at").defaultNow().notNull(),
    checkedAt: fecha("checked_at"),
    updatedAt: fecha("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [
    unique("ad_account_workspace_platform_external_uq").on(tabla.workspaceId, tabla.platform, tabla.externalId),
    // Una cuenta por plataforma y web (los nulos no chocan entre sí).
    unique("ad_account_site_platform_uq").on(tabla.siteId, tabla.platform),
    // Destino de las claves foráneas compuestas.
    unique("ad_account_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    foreignKey({
      name: "ad_account_provider_account_fk",
      columns: [tabla.providerAccountId, tabla.workspaceId],
      foreignColumns: [providerAccount.id, providerAccount.workspaceId],
    }),
    foreignKey({
      name: "ad_account_site_fk",
      columns: [tabla.siteId, tabla.workspaceId],
      foreignColumns: [site.id, site.workspaceId],
    }),
    index("ad_account_workspace_idx").on(tabla.workspaceId, tabla.platform),
    check("ad_account_platform_ck", enLista(tabla.platform, AD_PLATFORMS)),
    check("ad_account_status_ck", enLista(tabla.status, AD_ACCOUNT_STATUSES)),
    check("ad_account_currency_ck", sql`${tabla.currencyCode} ~ '^[A-Z]{3}$'`),
    check("ad_account_time_zone_ck", sql`length(${tabla.timeZone}) between 1 and 64`),
    check(
      "ad_account_external_id_ck",
      sql`(${tabla.platform} = 'google_ads' and ${tabla.externalId} ~ '^[0-9]{10}$')
        or (${tabla.platform} = 'meta_ads' and ${tabla.externalId} ~ '^act_[0-9]{1,20}$')
        or (${tabla.platform} = 'tiktok_ads' and ${tabla.externalId} ~ '^[0-9]{1,24}$')`,
    ),
    check("ad_account_login_customer_ck", sql`${tabla.loginCustomerId} is null or ${tabla.loginCustomerId} ~ '^[0-9]{10}$'`),
    check("ad_account_display_name_ck", sql`${tabla.displayName} is null or length(${tabla.displayName}) <= ${sql.raw(String(EXTERNAL_NAME_MAX))}`),
  ],
);

/** Campaña de una cuenta publicitaria. Se marca terminada o pausada, nunca se borra. */
export const adCampaign = pgTable(
  "ad_campaign",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    adAccountId: uuid("ad_account_id").notNull(),
    externalId: text("external_id").notNull(),
    /** Nombre externo acotado: nunca se interpola en textos del servidor. */
    name: text("name").notNull(),
    status: text("status").notNull().default("otra"),
    firstSeenAt: fecha("first_seen_at").defaultNow().notNull(),
    lastSeenAt: fecha("last_seen_at").defaultNow().notNull(),
  },
  (tabla) => [
    unique("ad_campaign_account_external_uq").on(tabla.adAccountId, tabla.externalId),
    // Destino de las claves foráneas compuestas (reglas de alerta por campaña).
    unique("ad_campaign_id_workspace_uq").on(tabla.id, tabla.workspaceId),
    foreignKey({
      name: "ad_campaign_account_fk",
      columns: [tabla.adAccountId, tabla.workspaceId],
      foreignColumns: [adAccount.id, adAccount.workspaceId],
    }),
    index("ad_campaign_workspace_account_idx").on(tabla.workspaceId, tabla.adAccountId),
    check("ad_campaign_status_ck", enLista(tabla.status, AD_CAMPAIGN_STATUSES)),
    check("ad_campaign_name_ck", sql`length(${tabla.name}) <= ${sql.raw(String(EXTERNAL_NAME_MAX))}`),
    check("ad_campaign_external_id_ck", sql`length(${tabla.externalId}) between 1 and 64`),
  ],
);

/**
 * Tipos de cambio diarios del BCE (unidades de moneda por 1 EUR). Dato público, sin espacio de
 * trabajo. Una fila por fecha y moneda; se escribe con `ON CONFLICT DO NOTHING`.
 */
export const fxRateDaily = pgTable(
  "fx_rate_daily",
  {
    rateDate: date("rate_date", { mode: "string" }).notNull(),
    currencyCode: text("currency_code").notNull(),
    eurRate: numeric("eur_rate", { precision: 18, scale: 8 }).notNull(),
    fetchedAt: fecha("fetched_at").defaultNow().notNull(),
  },
  (tabla) => [
    unique("fx_rate_daily_uq").on(tabla.rateDate, tabla.currencyCode),
    check("fx_rate_daily_currency_ck", sql`${tabla.currencyCode} ~ '^[A-Z]{3}$'`),
    check("fx_rate_daily_rate_ck", sql`${tabla.eurRate} > 0`),
  ],
);
