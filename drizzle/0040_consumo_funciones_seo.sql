CREATE TABLE "seo_site_feature" (
	"site_id" uuid NOT NULL,
	"feature" text NOT NULL,
	"workspace_id" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_site_feature_pk" PRIMARY KEY("site_id","feature"),
	CONSTRAINT "seo_site_feature_feature_ck" CHECK ("seo_site_feature"."feature" in ('auditoria', 'posiciones', 'competidores', 'backlinks', 'investigacion', 'enriquecimiento'))
);
--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "usd_eur_rate" numeric(8, 4) DEFAULT '0.9200' NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_site_feature" ADD CONSTRAINT "seo_site_feature_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_site_feature" ADD CONSTRAINT "seo_site_feature_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD CONSTRAINT "workspace_setting_usd_eur_rate_ck" CHECK ("workspace_setting"."usd_eur_rate" between 0.1 and 10);--> statement-breakpoint
INSERT INTO "seo_site_feature" ("site_id", "feature", "workspace_id", "enabled")
SELECT sm."site_id", f."feature", sm."workspace_id", true
FROM "site_module" sm
INNER JOIN "workspace_module" wm ON wm."workspace_id" = sm."workspace_id" AND wm."module" = sm."module"
CROSS JOIN (VALUES ('auditoria'), ('posiciones'), ('competidores'), ('backlinks'), ('investigacion'), ('enriquecimiento')) AS f("feature")
WHERE sm."module" = 'seo' AND sm."enabled" = true AND wm."enabled" = true
ON CONFLICT DO NOTHING;
