CREATE TABLE "seo_backlink_domain" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"rank" integer,
	"backlinks" integer NOT NULL,
	"spam_score" integer,
	"first_seen" timestamp with time zone,
	CONSTRAINT "seo_backlink_domain_uq" UNIQUE("snapshot_id","domain"),
	CONSTRAINT "seo_backlink_domain_domain_ck" CHECK (char_length("seo_backlink_domain"."domain") between 1 and 253 and "seo_backlink_domain"."domain" !~ '[
]'),
	CONSTRAINT "seo_backlink_domain_metrics_ck" CHECK ("seo_backlink_domain"."backlinks" >= 0 and ("seo_backlink_domain"."rank" is null or "seo_backlink_domain"."rank" >= 0) and ("seo_backlink_domain"."spam_score" is null or "seo_backlink_domain"."spam_score" between 0 and 100))
);
--> statement-breakpoint
CREATE TABLE "seo_backlink_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"month" date NOT NULL,
	"target" text NOT NULL,
	"backlinks" integer NOT NULL,
	"referring_domains" integer NOT NULL,
	"referring_pages" integer,
	"broken_backlinks" integer,
	"rank" integer,
	"domains_complete" boolean DEFAULT true NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_backlink_snapshot_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_backlink_snapshot_month_uq" UNIQUE("site_id","month"),
	CONSTRAINT "seo_backlink_snapshot_counts_ck" CHECK ("seo_backlink_snapshot"."backlinks" >= 0 and "seo_backlink_snapshot"."referring_domains" >= 0 and ("seo_backlink_snapshot"."referring_pages" is null or "seo_backlink_snapshot"."referring_pages" >= 0) and ("seo_backlink_snapshot"."broken_backlinks" is null or "seo_backlink_snapshot"."broken_backlinks" >= 0) and ("seo_backlink_snapshot"."rank" is null or "seo_backlink_snapshot"."rank" >= 0)),
	CONSTRAINT "seo_backlink_snapshot_target_ck" CHECK (char_length("seo_backlink_snapshot"."target") between 1 and 253)
);
--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" DROP CONSTRAINT "seo_cost_ledger_kind_ck";--> statement-breakpoint
ALTER TABLE "seo_competitor" ADD COLUMN "last_read_week" date;--> statement-breakpoint
ALTER TABLE "seo_competitor" ADD COLUMN "last_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seo_backlink_domain" ADD CONSTRAINT "seo_backlink_domain_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_backlink_domain" ADD CONSTRAINT "seo_backlink_domain_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_backlink_domain" ADD CONSTRAINT "seo_backlink_domain_snapshot_fk" FOREIGN KEY ("snapshot_id","workspace_id") REFERENCES "public"."seo_backlink_snapshot"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_backlink_snapshot" ADD CONSTRAINT "seo_backlink_snapshot_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_backlink_snapshot" ADD CONSTRAINT "seo_backlink_snapshot_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_backlink_domain_snapshot_idx" ON "seo_backlink_domain" USING btree ("workspace_id","snapshot_id");--> statement-breakpoint
CREATE INDEX "seo_backlink_snapshot_site_idx" ON "seo_backlink_snapshot" USING btree ("workspace_id","site_id","month");--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" ADD CONSTRAINT "seo_cost_ledger_kind_ck" CHECK ("seo_cost_ledger"."kind" in ('posiciones', 'auditoria', 'investigacion', 'competidores', 'backlinks', 'llm'));