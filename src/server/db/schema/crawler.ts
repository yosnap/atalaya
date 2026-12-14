import { sql } from "drizzle-orm";
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth";
import { site } from "./core";
import { seoAudit } from "./seo";

const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

const fkWeb = (nombre: string, tabla: { siteId: never; workspaceId: never }) =>
  foreignKey({ name: nombre, columns: [tabla.siteId, tabla.workspaceId], foreignColumns: [site.id, site.workspaceId] }).onDelete("cascade");

const fkAuditoria = (nombre: string, tabla: { auditId: never; workspaceId: never }) =>
  foreignKey({ name: nombre, columns: [tabla.auditId, tabla.workspaceId], foreignColumns: [seoAudit.id, seoAudit.workspaceId] }).onDelete("cascade");

/**
 * Páginas del último rastreo (dos últimas auditorías terminadas). Todo el texto viene de la web rastreada: es dato,
 * está acotado en longitud y nunca se interpreta. No se guarda HTML.
 */
export const seoPage = pgTable(
  "seo_page",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    /** Orden de aparición en la respuesta del proveedor: da un orden determinista. */
    position: integer("position").notNull(),
    url: text("url").notNull(),
    finalUrl: text("final_url"),
    statusCode: integer("status_code"),
    resourceType: text("resource_type"),
    responseMs: integer("response_ms"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    words: integer("words"),
    clickDepth: integer("click_depth"),
    title: text("title"),
    titleLength: integer("title_length"),
    description: text("description"),
    descriptionLength: integer("description_length"),
    h1Count: integer("h1_count").notNull().default(0),
    h1Text: text("h1_text"),
    h2Count: integer("h2_count").notNull().default(0),
    /** `ninguna`, `propia` (apunta a sí misma) u `otra` (apunta a otra URL). */
    canonicalState: text("canonical_state").notNull().default("ninguna"),
    canonicalUrl: text("canonical_url"),
    hasSchema: boolean("has_schema").notNull().default(false),
    ogComplete: boolean("og_complete").notNull().default(false),
    twitterComplete: boolean("twitter_complete").notNull().default(false),
    internalLinksOut: integer("internal_links_out").notNull().default(0),
    externalLinksOut: integer("external_links_out").notNull().default(0),
    inboundLinks: integer("inbound_links").notNull().default(0),
    /** Comprobaciones del proveedor que se cumplen en esta página (solo las verdaderas y acotadas). */
    checks: jsonb("checks").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Cuántas páginas de la auditoría comparten título, descripción, H1 o canonical con esta (0 si no tiene valor); se calcula en la ingesta. */
    dupTitle: integer("dup_title").notNull().default(0),
    dupDescription: integer("dup_description").notNull().default(0),
    dupH1: integer("dup_h1").notNull().default(0),
    dupCanonical: integer("dup_canonical").notNull().default(0),
    /** Alguna imagen de la página aparece sin texto alternativo. */
    sinAlt: boolean("sin_alt").notNull().default(false),
    /** `null` = desconocido (rastreos anteriores a que se guardara); `false` con `nonIndexableReason` cuando no se puede indexar. */
    indexable: boolean("indexable"),
    nonIndexableReason: text("non_indexable_reason"),
  },
  (t) => [
    fkWeb("seo_page_site_fk", t as never),
    fkAuditoria("seo_page_audit_fk", t as never),
    index("seo_page_audit_idx").on(t.workspaceId, t.siteId, t.auditId, t.position),
    uniqueIndex("seo_page_audit_url_uq").on(t.workspaceId, t.siteId, t.auditId, t.url),
    index("seo_page_audit_status_idx").on(t.workspaceId, t.siteId, t.auditId, t.statusCode),
    check("seo_page_indexable_ck", sql`(${t.indexable} is distinct from false and ${t.nonIndexableReason} is null) or (${t.indexable} = false and ${t.nonIndexableReason} in ('estado-no-2xx','bloqueada-robots','noindex','canonica-otra'))`),
    check("seo_page_values_ck", sql`char_length(${t.url}) <= 2048 and (${t.title} is null or char_length(${t.title}) <= 500) and (${t.description} is null or char_length(${t.description}) <= 1000)`),
  ],
);

/** Destino único de enlace por auditoría; `uses` cuenta las apariciones. Un destino tiene un problema si alguna aparición lo tiene. */
export const seoLink = pgTable(
  "seo_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    url: text("url").notNull(),
    /** `enlace`, `canonica`, `redireccion`, `alternativo` u `otro`. */
    kind: text("kind").notNull().default("enlace"),
    /** `interno` o `externo`. */
    scope: text("scope").notNull(),
    /** `http`, `https`, `mailto`, `tel` u `otro`. */
    scheme: text("scheme").notNull().default("https"),
    uses: integer("uses").notNull().default(1),
    dofollow: boolean("dofollow").notNull().default(true),
    nofollowUses: integer("nofollow_uses").notNull().default(0),
    emptyAnchorUses: integer("empty_anchor_uses").notNull().default(0),
    isBroken: boolean("is_broken").notNull().default(false),
    statusCode: integer("status_code"),
  },
  (t) => [
    fkWeb("seo_link_site_fk", t as never),
    fkAuditoria("seo_link_audit_fk", t as never),
    index("seo_link_audit_idx").on(t.workspaceId, t.siteId, t.auditId, t.scope),
    index("seo_link_audit_broken_idx").on(t.workspaceId, t.siteId, t.auditId, t.isBroken),
    index("seo_link_audit_url_idx").on(t.workspaceId, t.siteId, t.auditId, t.url),
    check("seo_link_values_ck", sql`char_length(${t.url}) <= 2048 and ${t.uses} >= 1`),
  ],
);

/** Aparición de un destino de enlace en una página de origen (puente de «Páginas de origen»). */
export const seoLinkSource = pgTable(
  "seo_link_source",
  {
    linkId: uuid("link_id").notNull(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    /** Posición de la aparición en la lectura: orden determinista y clave dentro del destino. */
    position: integer("position").notNull(),
    pageUrl: text("page_url").notNull(),
    anchor: text("anchor"),
    nofollow: boolean("nofollow").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.linkId, t.position] }),
    foreignKey({ name: "seo_link_source_link_fk", columns: [t.linkId], foreignColumns: [seoLink.id] }).onDelete("cascade"),
    fkWeb("seo_link_source_site_fk", t as never),
    index("seo_link_source_audit_idx").on(t.workspaceId, t.siteId, t.auditId, t.pageUrl),
    check("seo_link_source_values_ck", sql`char_length(${t.pageUrl}) <= 2048 and (${t.anchor} is null or char_length(${t.anchor}) <= 300)`),
  ],
);

/** Destino único de imagen por auditoría. */
export const seoImage = pgTable(
  "seo_image",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    url: text("url").notNull(),
    scope: text("scope").notNull(),
    /** Extensión normalizada (`png`, `svg`...), `data` para Data URI o nulo. */
    format: text("format"),
    uses: integer("uses").notNull().default(1),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    statusCode: integer("status_code"),
    isBroken: boolean("is_broken").notNull().default(false),
    missingAltUses: integer("missing_alt_uses").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
  },
  (t) => [
    fkWeb("seo_image_site_fk", t as never),
    fkAuditoria("seo_image_audit_fk", t as never),
    index("seo_image_audit_idx").on(t.workspaceId, t.siteId, t.auditId, t.scope),
    check("seo_image_values_ck", sql`char_length(${t.url}) <= 2048 and ${t.uses} >= 1`),
  ],
);

export const seoImageSource = pgTable(
  "seo_image_source",
  {
    imageId: uuid("image_id").notNull(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    position: integer("position").notNull(),
    pageUrl: text("page_url").notNull(),
    alt: text("alt"),
  },
  (t) => [
    primaryKey({ columns: [t.imageId, t.position] }),
    foreignKey({ name: "seo_image_source_image_fk", columns: [t.imageId], foreignColumns: [seoImage.id] }).onDelete("cascade"),
    fkWeb("seo_image_source_site_fk", t as never),
    index("seo_image_source_audit_idx").on(t.workspaceId, t.siteId, t.auditId, t.pageUrl),
    check("seo_image_source_values_ck", sql`char_length(${t.pageUrl}) <= 2048 and (${t.alt} is null or char_length(${t.alt}) <= 300)`),
  ],
);

/** Recuento de páginas por regla en cada auditoría: no se puede reconstruir de `seo_issue` (deduplicada por huella). */
export const seoAuditCheckCount = pgTable(
  "seo_audit_check_count",
  {
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    auditId: uuid("audit_id").notNull(),
    checkCode: text("check_code").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.auditId, t.checkCode] }),
    fkWeb("seo_audit_check_count_site_fk", t as never),
    fkAuditoria("seo_audit_check_count_audit_fk", t as never),
    check("seo_audit_check_count_ck", sql`${t.count} >= 0`),
  ],
);

/**
 * Regla de exclusión de una web: un patrón de ruta (exacto o con `*` final). Los problemas de contenido de las URL que
 * cumplen una regla activa pasan a `excluido` y no entran en el plan de acción. Se desactiva (`active = false`), nunca se borra.
 */
export const seoSiteExclusion = pgTable(
  "seo_site_exclusion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: workspaceId(),
    siteId: uuid("site_id").notNull(),
    pattern: text("pattern").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    fkWeb("seo_site_exclusion_site_fk", t as never),
    uniqueIndex("seo_site_exclusion_pattern_uq").on(t.siteId, t.pattern),
    check("seo_site_exclusion_pattern_ck", sql`${t.pattern} like '/%' and char_length(${t.pattern}) <= 200`),
  ],
);
