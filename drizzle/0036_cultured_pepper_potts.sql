CREATE TABLE "cwv_url_reading" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"watched_url_id" uuid NOT NULL,
	"day" date NOT NULL,
	"fcp_ms" integer,
	"lcp_ms" integer,
	"cls" numeric(8, 4),
	"ttfb_ms" integer,
	"tbt_ms" integer,
	"si_ms" integer,
	"score" integer,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cwv_url_reading_values_ck" CHECK (("cwv_url_reading"."score" is null or "cwv_url_reading"."score" between 0 and 100) and ("cwv_url_reading"."cls" is null or "cwv_url_reading"."cls" >= 0))
);
--> statement-breakpoint
CREATE TABLE "cwv_watched_url" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"url" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cwv_watched_url_id_scope_uq" UNIQUE("id","workspace_id","site_id"),
	CONSTRAINT "cwv_watched_url_url_ck" CHECK (char_length("cwv_watched_url"."url") between 8 and 2048 and "cwv_watched_url"."url" ~ '^https?://')
);
--> statement-breakpoint
CREATE TABLE "uptime_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"ok" boolean NOT NULL,
	"status_code" integer,
	"response_ms" integer,
	"error" text,
	"confirmation" boolean DEFAULT false NOT NULL,
	CONSTRAINT "uptime_check_values_ck" CHECK (("uptime_check"."status_code" is null or "uptime_check"."status_code" between 100 and 599) and ("uptime_check"."response_ms" is null or "uptime_check"."response_ms" >= 0) and ("uptime_check"."error" is null or char_length("uptime_check"."error") <= 300))
);
--> statement-breakpoint
CREATE TABLE "uptime_incident" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"reason" text NOT NULL,
	CONSTRAINT "uptime_incident_reason_ck" CHECK (char_length("uptime_incident"."reason") between 1 and 300),
	CONSTRAINT "uptime_incident_closed_ck" CHECK ("uptime_incident"."closed_at" is null or "uptime_incident"."closed_at" >= "uptime_incident"."opened_at")
);
--> statement-breakpoint
CREATE TABLE "uptime_setting" (
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"interval_minutes" integer DEFAULT 10 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uptime_setting_workspace_id_site_id_pk" PRIMARY KEY("workspace_id","site_id"),
	CONSTRAINT "uptime_setting_interval_ck" CHECK ("uptime_setting"."interval_minutes" between 5 and 60)
);
--> statement-breakpoint
ALTER TABLE "cwv_url_reading" ADD CONSTRAINT "cwv_url_reading_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cwv_url_reading" ADD CONSTRAINT "cwv_url_reading_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cwv_url_reading" ADD CONSTRAINT "cwv_url_reading_url_fk" FOREIGN KEY ("watched_url_id","workspace_id","site_id") REFERENCES "public"."cwv_watched_url"("id","workspace_id","site_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cwv_watched_url" ADD CONSTRAINT "cwv_watched_url_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cwv_watched_url" ADD CONSTRAINT "cwv_watched_url_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_check" ADD CONSTRAINT "uptime_check_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_check" ADD CONSTRAINT "uptime_check_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_incident" ADD CONSTRAINT "uptime_incident_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_incident" ADD CONSTRAINT "uptime_incident_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_setting" ADD CONSTRAINT "uptime_setting_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uptime_setting" ADD CONSTRAINT "uptime_setting_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cwv_url_reading_day_uq" ON "cwv_url_reading" USING btree ("watched_url_id","day");--> statement-breakpoint
CREATE INDEX "cwv_url_reading_site_day_idx" ON "cwv_url_reading" USING btree ("workspace_id","site_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "cwv_watched_url_uq" ON "cwv_watched_url" USING btree ("workspace_id","site_id","url");--> statement-breakpoint
CREATE INDEX "uptime_check_site_time_idx" ON "uptime_check" USING btree ("workspace_id","site_id","checked_at");--> statement-breakpoint
CREATE INDEX "uptime_incident_site_idx" ON "uptime_incident" USING btree ("workspace_id","site_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uptime_incident_open_uq" ON "uptime_incident" USING btree ("workspace_id","site_id") WHERE "uptime_incident"."closed_at" is null;