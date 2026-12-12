CREATE TABLE "gsc_query_enrichment" (
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"keyword" text NOT NULL,
	"country" text NOT NULL,
	"volume" integer,
	"cpc" numeric(10, 4),
	"keyword_difficulty" integer,
	"competition" numeric(6, 4),
	"intent" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gsc_query_enrichment_workspace_id_site_id_keyword_country_pk" PRIMARY KEY("workspace_id","site_id","keyword","country"),
	CONSTRAINT "gsc_query_enrichment_keyword_ck" CHECK (char_length("gsc_query_enrichment"."keyword") between 1 and 200 and "gsc_query_enrichment"."keyword" !~ '[
]'),
	CONSTRAINT "gsc_query_enrichment_country_ck" CHECK ("gsc_query_enrichment"."country" ~ '^[a-z]{2}$'),
	CONSTRAINT "gsc_query_enrichment_metrics_ck" CHECK (("gsc_query_enrichment"."volume" is null or "gsc_query_enrichment"."volume" >= 0) and ("gsc_query_enrichment"."cpc" is null or "gsc_query_enrichment"."cpc" >= 0) and ("gsc_query_enrichment"."keyword_difficulty" is null or "gsc_query_enrichment"."keyword_difficulty" between 0 and 100) and ("gsc_query_enrichment"."competition" is null or "gsc_query_enrichment"."competition" between 0 and 1))
);
--> statement-breakpoint
CREATE TABLE "gsc_report_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"cache_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gsc_report_cache_key_ck" CHECK (char_length("gsc_report_cache"."cache_key") between 1 and 300),
	CONSTRAINT "gsc_report_cache_expiry_ck" CHECK ("gsc_report_cache"."expires_at" > "gsc_report_cache"."fetched_at")
);
--> statement-breakpoint
ALTER TABLE "gsc_query_enrichment" ADD CONSTRAINT "gsc_query_enrichment_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_query_enrichment" ADD CONSTRAINT "gsc_query_enrichment_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_report_cache" ADD CONSTRAINT "gsc_report_cache_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_report_cache" ADD CONSTRAINT "gsc_report_cache_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gsc_report_cache_key_uq" ON "gsc_report_cache" USING btree ("workspace_id","site_id","cache_key");--> statement-breakpoint
CREATE INDEX "gsc_report_cache_expires_idx" ON "gsc_report_cache" USING btree ("expires_at");