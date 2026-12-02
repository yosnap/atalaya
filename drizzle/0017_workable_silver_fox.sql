CREATE TABLE "report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sections" jsonb NOT NULL,
	"period" text DEFAULT 'mes_anterior' NOT NULL,
	"schedule" jsonb DEFAULT '{"tipo":"ninguna"}'::jsonb NOT NULL,
	"next_send_at" timestamp with time zone,
	"ai_summary" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "report_name_ck" CHECK (length("report"."name") between 1 and 120),
	CONSTRAINT "report_period_ck" CHECK ("report"."period" in ('mes_anterior', 'semana_anterior', 'ultimos_30_dias')),
	CONSTRAINT "report_sections_ck" CHECK (jsonb_typeof("report"."sections") = 'array' and jsonb_array_length("report"."sections") between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "report_access_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"link_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_access_code_attempts_ck" CHECK ("report_access_code"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "report_ai_summary" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"input_hash" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"text" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_ai_summary_input_uq" UNIQUE("report_id","period_key","input_hash"),
	CONSTRAINT "report_ai_summary_text_ck" CHECK (length("report_ai_summary"."text") between 1 and 1500)
);
--> statement-breakpoint
CREATE TABLE "report_branding" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"company_name" text NOT NULL,
	"logo" "bytea",
	"logo_mime" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_branding_name_ck" CHECK (length("report_branding"."company_name") between 1 and 80),
	CONSTRAINT "report_branding_logo_ck" CHECK (("report_branding"."logo" is null) = ("report_branding"."logo_mime" is null) and ("report_branding"."logo" is null or octet_length("report_branding"."logo") <= 262144)),
	CONSTRAINT "report_branding_mime_ck" CHECK ("report_branding"."logo_mime" is null or "report_branding"."logo_mime" in ('image/png', 'image/jpeg'))
);
--> statement-breakpoint
CREATE TABLE "report_delivery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"provider_message_id" text,
	"error_code" text,
	"recipient_hash" text,
	"started_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_delivery_period_uq" UNIQUE("report_id","period_key"),
	CONSTRAINT "report_delivery_status_ck" CHECK ("report_delivery"."status" in ('pendiente', 'enviando', 'enviado', 'sin_destinatario', 'fallido', 'incierto')),
	CONSTRAINT "report_delivery_attempts_ck" CHECK ("report_delivery"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "report_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	CONSTRAINT "report_link_token_hash_uq" UNIQUE("token_hash"),
	CONSTRAINT "report_link_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "report_link_reason_ck" CHECK ("report_link"."revoked_reason" is null or "report_link"."revoked_reason" in ('revocado', 'regenerado')),
	CONSTRAINT "report_link_revoked_ck" CHECK (("report_link"."revoked_at" is null) = ("report_link"."revoked_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "report_recipient_state" (
	"report_id" uuid NOT NULL,
	"workspace_id" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"link_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "report_session_token_hash_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "provider_account" DROP CONSTRAINT "provider_account_provider_ck";--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_access_code" ADD CONSTRAINT "report_access_code_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_access_code" ADD CONSTRAINT "report_access_code_link_fk" FOREIGN KEY ("link_id","workspace_id") REFERENCES "public"."report_link"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_ai_summary" ADD CONSTRAINT "report_ai_summary_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_ai_summary" ADD CONSTRAINT "report_ai_summary_report_fk" FOREIGN KEY ("report_id","workspace_id") REFERENCES "public"."report"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_branding" ADD CONSTRAINT "report_branding_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_delivery" ADD CONSTRAINT "report_delivery_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_delivery" ADD CONSTRAINT "report_delivery_report_fk" FOREIGN KEY ("report_id","workspace_id") REFERENCES "public"."report"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_link" ADD CONSTRAINT "report_link_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_link" ADD CONSTRAINT "report_link_report_fk" FOREIGN KEY ("report_id","workspace_id") REFERENCES "public"."report"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_recipient_state" ADD CONSTRAINT "report_recipient_state_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_recipient_state" ADD CONSTRAINT "report_recipient_state_report_fk" FOREIGN KEY ("report_id","workspace_id") REFERENCES "public"."report"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_session" ADD CONSTRAINT "report_session_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_session" ADD CONSTRAINT "report_session_link_fk" FOREIGN KEY ("link_id","workspace_id") REFERENCES "public"."report_link"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_site_idx" ON "report" USING btree ("workspace_id","site_id");--> statement-breakpoint
CREATE INDEX "report_next_send_idx" ON "report" USING btree ("next_send_at") WHERE "report"."active" and "report"."next_send_at" is not null;--> statement-breakpoint
CREATE INDEX "report_access_code_link_idx" ON "report_access_code" USING btree ("link_id","created_at");--> statement-breakpoint
CREATE INDEX "report_access_code_expires_idx" ON "report_access_code" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "report_ai_summary_workspace_idx" ON "report_ai_summary" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "report_delivery_workspace_idx" ON "report_delivery" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "report_link_active_uq" ON "report_link" USING btree ("report_id") WHERE "report_link"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "report_recipient_state_report_uq" ON "report_recipient_state" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "report_session_link_idx" ON "report_session" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "report_session_expires_idx" ON "report_session" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "provider_account" ADD CONSTRAINT "provider_account_provider_ck" CHECK ("provider_account"."provider" in ('google', 'crmdev', 'dataforseo', 'meta', 'tiktok', 'resend', 'anthropic', 'openai'));