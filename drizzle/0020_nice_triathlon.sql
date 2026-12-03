CREATE TABLE "ai_call" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid,
	"thread_id" uuid,
	"surface" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"state" text DEFAULT 'reservada' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_call_surface_ck" CHECK ("ai_call"."surface" in ('chat', 'plan')),
	CONSTRAINT "ai_call_actor_kind_ck" CHECK ("ai_call"."actor_kind" in ('usuario', 'clave')),
	CONSTRAINT "ai_call_state_ck" CHECK ("ai_call"."state" in ('reservada', 'ok', 'error', 'cancelada')),
	CONSTRAINT "ai_call_tokens_ck" CHECK (("ai_call"."input_tokens" is null or "ai_call"."input_tokens" >= 0) and ("ai_call"."output_tokens" is null or "ai_call"."output_tokens" >= 0))
);
--> statement-breakpoint
CREATE TABLE "seo_advisor_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"thread_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_advisor_message_role_ck" CHECK ("seo_advisor_message"."role" in ('user', 'assistant')),
	CONSTRAINT "seo_advisor_message_content_ck" CHECK (char_length("seo_advisor_message"."content") between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "seo_advisor_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"thread_id" uuid NOT NULL,
	"content" text NOT NULL,
	"generated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_advisor_plan_content_ck" CHECK (char_length("seo_advisor_plan"."content") between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "seo_advisor_thread" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"kind" text DEFAULT 'chat' NOT NULL,
	"title" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_advisor_thread_id_ws_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_advisor_thread_kind_ck" CHECK ("seo_advisor_thread"."kind" in ('chat', 'plan')),
	CONSTRAINT "seo_advisor_thread_title_ck" CHECK (char_length("seo_advisor_thread"."title") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "ai_advisor_chat_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "ai_advisor_plan_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "ai_advisor_daily_limit" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_call" ADD CONSTRAINT "ai_call_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_call" ADD CONSTRAINT "ai_call_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_call" ADD CONSTRAINT "ai_call_thread_id_seo_advisor_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."seo_advisor_thread"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_message" ADD CONSTRAINT "seo_advisor_message_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_message" ADD CONSTRAINT "seo_advisor_message_thread_fk" FOREIGN KEY ("thread_id","workspace_id") REFERENCES "public"."seo_advisor_thread"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_plan" ADD CONSTRAINT "seo_advisor_plan_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_plan" ADD CONSTRAINT "seo_advisor_plan_thread_fk" FOREIGN KEY ("thread_id","workspace_id") REFERENCES "public"."seo_advisor_thread"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_thread" ADD CONSTRAINT "seo_advisor_thread_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_thread" ADD CONSTRAINT "seo_advisor_thread_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_call_ws_created_idx" ON "ai_call" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_call_thread_idx" ON "ai_call" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "seo_advisor_message_thread_idx" ON "seo_advisor_message" USING btree ("workspace_id","thread_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_advisor_plan_thread_idx" ON "seo_advisor_plan" USING btree ("workspace_id","thread_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_advisor_thread_site_ws_idx" ON "seo_advisor_thread" USING btree ("workspace_id","site_id","updated_at");--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD CONSTRAINT "workspace_setting_ai_limit_ck" CHECK ("workspace_setting"."ai_advisor_daily_limit" between 0 and 1000);