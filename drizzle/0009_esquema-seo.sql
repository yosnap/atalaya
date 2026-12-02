CREATE TABLE "seo_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"status" text DEFAULT 'solicitada' NOT NULL,
	"provider_task_id" text,
	"max_pages" integer NOT NULL,
	"javascript" boolean DEFAULT false NOT NULL,
	"pages_crawled" integer DEFAULT 0 NOT NULL,
	"health_score" integer,
	"cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"requested_by" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"error_code" text,
	CONSTRAINT "seo_audit_provider_task_uq" UNIQUE("provider_task_id"),
	CONSTRAINT "seo_audit_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_audit_status_ck" CHECK ("seo_audit"."status" in ('solicitada', 'rastreando', 'procesando', 'terminada', 'fallida', 'cancelada_por_presupuesto')),
	CONSTRAINT "seo_audit_pages_ck" CHECK ("seo_audit"."max_pages" between 1 and 1000 and "seo_audit"."pages_crawled" >= 0),
	CONSTRAINT "seo_audit_health_ck" CHECK ("seo_audit"."health_score" is null or "seo_audit"."health_score" between 0 and 100),
	CONSTRAINT "seo_audit_cost_ck" CHECK ("seo_audit"."cost_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "seo_issue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"public_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"check_code" text NOT NULL,
	"severity" text NOT NULL,
	"url" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'abierto' NOT NULL,
	"first_seen_audit_id" uuid NOT NULL,
	"last_seen_audit_id" uuid NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "seo_issue_public_id_uq" UNIQUE("public_id"),
	CONSTRAINT "seo_issue_fingerprint_uq" UNIQUE("site_id","fingerprint"),
	CONSTRAINT "seo_issue_severity_ck" CHECK ("seo_issue"."severity" in ('critica', 'alta', 'media', 'baja')),
	CONSTRAINT "seo_issue_status_ck" CHECK ("seo_issue"."status" in ('abierto', 'resuelto')),
	CONSTRAINT "seo_issue_public_id_ck" CHECK ("seo_issue"."public_id" ~ '^iss_[a-z2-7]{20}$'),
	CONSTRAINT "seo_issue_detail_ck" CHECK (jsonb_typeof("seo_issue"."detail") = 'object' and pg_column_size("seo_issue"."detail") <= 8192),
	CONSTRAINT "seo_issue_url_ck" CHECK (char_length("seo_issue"."url") <= 2048)
);
--> statement-breakpoint
CREATE TABLE "seo_keyword" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"keyword" text NOT NULL,
	"location_code" integer DEFAULT 2724 NOT NULL,
	"language_code" text DEFAULT 'es' NOT NULL,
	"device" text DEFAULT 'movil' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_keyword_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_keyword_uq" UNIQUE("site_id","keyword","location_code","language_code","device"),
	CONSTRAINT "seo_keyword_text_ck" CHECK (char_length("seo_keyword"."keyword") between 1 and 200 and "seo_keyword"."keyword" !~ '[
]'),
	CONSTRAINT "seo_keyword_device_ck" CHECK ("seo_keyword"."device" in ('escritorio', 'movil')),
	CONSTRAINT "seo_keyword_language_ck" CHECK ("seo_keyword"."language_code" ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$')
);
--> statement-breakpoint
CREATE TABLE "seo_rank" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	"date" date NOT NULL,
	"position" integer,
	"url" text,
	"serp_features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_rank_keyword_date_uq" UNIQUE("keyword_id","date"),
	CONSTRAINT "seo_rank_position_ck" CHECK ("seo_rank"."position" is null or "seo_rank"."position" between 1 and 100),
	CONSTRAINT "seo_rank_features_ck" CHECK (jsonb_typeof("seo_rank"."serp_features") = 'array' and jsonb_array_length("seo_rank"."serp_features") <= 30),
	CONSTRAINT "seo_rank_url_ck" CHECK ("seo_rank"."url" is null or char_length("seo_rank"."url") <= 2048)
);
--> statement-breakpoint
CREATE TABLE "seo_site_setting" (
	"site_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"audit_mode" text DEFAULT 'demanda' NOT NULL,
	"audit_max_pages" integer DEFAULT 500 NOT NULL,
	"audit_javascript" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_site_setting_mode_ck" CHECK ("seo_site_setting"."audit_mode" in ('demanda', 'mensual')),
	CONSTRAINT "seo_site_setting_pages_ck" CHECK ("seo_site_setting"."audit_max_pages" between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "provider_account" DROP CONSTRAINT "provider_account_provider_ck";--> statement-breakpoint
ALTER TABLE "seo_audit" ADD CONSTRAINT "seo_audit_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD CONSTRAINT "seo_audit_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD CONSTRAINT "seo_audit_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_first_audit_fk" FOREIGN KEY ("first_seen_audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_last_audit_fk" FOREIGN KEY ("last_seen_audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_keyword" ADD CONSTRAINT "seo_keyword_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_keyword" ADD CONSTRAINT "seo_keyword_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_rank" ADD CONSTRAINT "seo_rank_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_rank" ADD CONSTRAINT "seo_rank_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_rank" ADD CONSTRAINT "seo_rank_keyword_fk" FOREIGN KEY ("keyword_id","workspace_id") REFERENCES "public"."seo_keyword"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_site_setting" ADD CONSTRAINT "seo_site_setting_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_site_setting" ADD CONSTRAINT "seo_site_setting_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seo_audit_active_uq" ON "seo_audit" USING btree ("site_id") WHERE "seo_audit"."status" in ('solicitada', 'rastreando', 'procesando');--> statement-breakpoint
CREATE INDEX "seo_audit_site_idx" ON "seo_audit" USING btree ("workspace_id","site_id","requested_at");--> statement-breakpoint
CREATE INDEX "seo_issue_site_status_idx" ON "seo_issue" USING btree ("workspace_id","site_id","status","severity");--> statement-breakpoint
CREATE INDEX "seo_keyword_site_idx" ON "seo_keyword" USING btree ("workspace_id","site_id","active");--> statement-breakpoint
CREATE INDEX "seo_rank_site_date_idx" ON "seo_rank" USING btree ("workspace_id","site_id","date");--> statement-breakpoint
ALTER TABLE "provider_account" ADD CONSTRAINT "provider_account_provider_ck" CHECK ("provider_account"."provider" in ('google', 'crmdev', 'dataforseo'));