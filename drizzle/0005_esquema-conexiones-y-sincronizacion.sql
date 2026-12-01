CREATE TABLE "provider_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"status" text DEFAULT 'activa' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"credentials_encrypted" text,
	"scopes_granted" text[] DEFAULT '{}'::text[] NOT NULL,
	"account_email" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_account_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "provider_account_provider_ck" CHECK ("provider_account"."provider" in ('google', 'crmdev')),
	CONSTRAINT "provider_account_status_ck" CHECK ("provider_account"."status" in ('activa', 'error', 'revocada')),
	CONSTRAINT "provider_account_label_ck" CHECK (length("provider_account"."label") between 1 and 200),
	CONSTRAINT "provider_account_credentials_format_ck" CHECK ("provider_account"."credentials_encrypted" is null or "provider_account"."credentials_encrypted" ~ '^v[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*:[A-Za-z0-9_-]+$')
);
--> statement-breakpoint
CREATE TABLE "oauth_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"state_hash" text NOT NULL,
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"code_verifier_encrypted" text NOT NULL,
	"return_to" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "oauth_state_hash_uq" UNIQUE("state_hash"),
	CONSTRAINT "oauth_state_verifier_format_ck" CHECK ("oauth_state"."code_verifier_encrypted" ~ '^v[0-9]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*:[A-Za-z0-9_-]+$')
);
--> statement-breakpoint
CREATE TABLE "sync_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"range_from" date,
	"range_to" date,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"rows_written" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"error_detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_job_source_ck" CHECK ("sync_job"."source" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "sync_job_kind_ck" CHECK ("sync_job"."kind" in ('diaria', 'relleno', 'foto')),
	CONSTRAINT "sync_job_status_ck" CHECK ("sync_job"."status" in ('pendiente', 'en_curso', 'completado', 'error')),
	CONSTRAINT "sync_job_range_ck" CHECK ("sync_job"."range_from" is null or "sync_job"."range_to" is null or "sync_job"."range_from" <= "sync_job"."range_to"),
	CONSTRAINT "sync_job_attempts_ck" CHECK ("sync_job"."attempts" >= 0 and "sync_job"."rows_written" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sync_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"range_from" date,
	"range_to" date,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "sync_request_source_ck" CHECK ("sync_request"."source" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "sync_request_kind_ck" CHECK ("sync_request"."kind" in ('relleno', 'demanda', 'reprogramar')),
	CONSTRAINT "sync_request_range_ck" CHECK ("sync_request"."range_from" is null or "sync_request"."range_to" is null or "sync_request"."range_from" <= "sync_request"."range_to")
);
--> statement-breakpoint
CREATE TABLE "workspace_setting" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"sync_hour_madrid" text DEFAULT '04:00' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_setting_sync_hour_ck" CHECK ("workspace_setting"."sync_hour_madrid" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "provider_account_id" uuid;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "resource_id" text;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "resource_label" text;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "resource_meta" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "day_basis" text;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "last_ok_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connection" ADD COLUMN "last_error_code" text;--> statement-breakpoint
ALTER TABLE "provider_account" ADD CONSTRAINT "provider_account_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_account" ADD CONSTRAINT "provider_account_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_state" ADD CONSTRAINT "oauth_state_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_state" ADD CONSTRAINT "oauth_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_job" ADD CONSTRAINT "sync_job_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_job" ADD CONSTRAINT "sync_job_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_request" ADD CONSTRAINT "sync_request_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_request" ADD CONSTRAINT "sync_request_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD CONSTRAINT "workspace_setting_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_account_workspace_idx" ON "provider_account" USING btree ("workspace_id","provider");--> statement-breakpoint
CREATE INDEX "oauth_state_expires_idx" ON "oauth_state" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sync_job_site_source_idx" ON "sync_job" USING btree ("workspace_id","site_id","source","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_job_foto_dia_uq" ON "sync_job" USING btree ("site_id","source","range_from") WHERE "sync_job"."kind" = 'foto';--> statement-breakpoint
CREATE INDEX "sync_request_pending_idx" ON "sync_request" USING btree ("requested_at") WHERE "sync_request"."claimed_at" is null;--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_provider_account_fk" FOREIGN KEY ("provider_account_id","workspace_id") REFERENCES "public"."provider_account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_site_source_uq" UNIQUE("site_id","source");--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_day_basis_ck" CHECK ("connection"."day_basis" is null or "connection"."day_basis" ~ '^(ga4:[A-Za-z][A-Za-z0-9_+/-]{0,63}|gsc:PT|cf:UTC|clarity:UTC)$');--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_resource_meta_ck" CHECK (jsonb_typeof("connection"."resource_meta") = 'object');