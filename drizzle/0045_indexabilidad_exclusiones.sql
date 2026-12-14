CREATE TABLE "seo_site_exclusion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"pattern" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_site_exclusion_pattern_ck" CHECK ("seo_site_exclusion"."pattern" like '/%' and char_length("seo_site_exclusion"."pattern") <= 200)
);
--> statement-breakpoint
ALTER TABLE "seo_issue" DROP CONSTRAINT "seo_issue_status_ck";--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "indexable" boolean;--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "non_indexable_reason" text;--> statement-breakpoint
ALTER TABLE "seo_site_exclusion" ADD CONSTRAINT "seo_site_exclusion_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_site_exclusion" ADD CONSTRAINT "seo_site_exclusion_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seo_site_exclusion_pattern_uq" ON "seo_site_exclusion" USING btree ("site_id","pattern");--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_status_ck" CHECK ("seo_issue"."status" in ('abierto', 'resuelto', 'ignorado', 'excluido'));--> statement-breakpoint
ALTER TABLE "seo_page" ADD CONSTRAINT "seo_page_indexable_ck" CHECK (("seo_page"."indexable" is distinct from false and "seo_page"."non_indexable_reason" is null) or ("seo_page"."indexable" = false and "seo_page"."non_indexable_reason" in ('estado-no-2xx','bloqueada-robots','noindex','canonica-otra')));