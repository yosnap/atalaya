CREATE TABLE "seo_competitor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_competitor_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_competitor_domain_uq" UNIQUE("site_id","domain"),
	CONSTRAINT "seo_competitor_domain_ck" CHECK ("seo_competitor"."domain" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length("seo_competitor"."domain") <= 253 and "seo_competitor"."domain" !~ '^www\.')
);
--> statement-breakpoint
CREATE TABLE "seo_competitor_ranking" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"competitor_id" uuid NOT NULL,
	"keyword" text NOT NULL,
	"position" integer NOT NULL,
	"volume" integer,
	"competition" numeric(6, 4),
	"cpc" numeric(10, 4),
	"keyword_difficulty" integer,
	"week_start" date NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_competitor_ranking_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_competitor_ranking_uq" UNIQUE("competitor_id","week_start","position"),
	CONSTRAINT "seo_competitor_ranking_keyword_ck" CHECK (char_length("seo_competitor_ranking"."keyword") between 1 and 200 and "seo_competitor_ranking"."keyword" !~ '[
]'),
	CONSTRAINT "seo_competitor_ranking_position_ck" CHECK ("seo_competitor_ranking"."position" between 1 and 100),
	CONSTRAINT "seo_competitor_ranking_metrics_ck" CHECK (("seo_competitor_ranking"."volume" is null or "seo_competitor_ranking"."volume" >= 0) and ("seo_competitor_ranking"."competition" is null or "seo_competitor_ranking"."competition" between 0 and 1) and ("seo_competitor_ranking"."cpc" is null or "seo_competitor_ranking"."cpc" >= 0) and ("seo_competitor_ranking"."keyword_difficulty" is null or "seo_competitor_ranking"."keyword_difficulty" between 0 and 100))
);
--> statement-breakpoint
CREATE TABLE "seo_keyword_research" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seed" text NOT NULL,
	"keyword" text NOT NULL,
	"volume" integer,
	"competition" numeric(6, 4),
	"cpc" numeric(10, 4),
	"source" text NOT NULL,
	"researched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"promoted_keyword_id" uuid,
	CONSTRAINT "seo_keyword_research_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_keyword_research_seed_ck" CHECK (char_length("seo_keyword_research"."seed") between 1 and 200 and "seo_keyword_research"."seed" !~ '[
]'),
	CONSTRAINT "seo_keyword_research_keyword_ck" CHECK (char_length("seo_keyword_research"."keyword") between 1 and 200 and "seo_keyword_research"."keyword" !~ '[
]'),
	CONSTRAINT "seo_keyword_research_metrics_ck" CHECK (("seo_keyword_research"."volume" is null or "seo_keyword_research"."volume" >= 0) and ("seo_keyword_research"."competition" is null or "seo_keyword_research"."competition" between 0 and 1) and ("seo_keyword_research"."cpc" is null or "seo_keyword_research"."cpc" >= 0))
);
--> statement-breakpoint
CREATE TABLE "seo_llm_mention" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"week_start" date NOT NULL,
	"mentioned" boolean NOT NULL,
	"cited" boolean NOT NULL,
	"position" integer,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_llm_mention_task_uq" UNIQUE("task_id"),
	CONSTRAINT "seo_llm_mention_uq" UNIQUE("question_id","provider","week_start"),
	CONSTRAINT "seo_llm_mention_provider_ck" CHECK ("seo_llm_mention"."provider" in ('chat_gpt', 'claude', 'gemini', 'perplexity')),
	CONSTRAINT "seo_llm_mention_position_ck" CHECK ("seo_llm_mention"."position" is null or "seo_llm_mention"."position" >= 1)
);
--> statement-breakpoint
CREATE TABLE "seo_llm_question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"question" text NOT NULL,
	"keyword_id" uuid,
	"source" text NOT NULL,
	"confirmada" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_llm_question_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_llm_question_text_uq" UNIQUE("site_id","question"),
	CONSTRAINT "seo_llm_question_text_ck" CHECK (char_length("seo_llm_question"."question") between 1 and 500 and "seo_llm_question"."question" !~ '[
]'),
	CONSTRAINT "seo_llm_question_source_ck" CHECK ("seo_llm_question"."source" in ('siembra', 'manual'))
);
--> statement-breakpoint
CREATE TABLE "seo_llm_task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text,
	"week_start" date NOT NULL,
	"provider_task_id" text,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"answer" text,
	"error_code" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "seo_llm_task_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "seo_llm_task_provider_task_uq" UNIQUE("provider_task_id"),
	CONSTRAINT "seo_llm_task_uq" UNIQUE("question_id","provider","week_start"),
	CONSTRAINT "seo_llm_task_provider_ck" CHECK ("seo_llm_task"."provider" in ('chat_gpt', 'claude', 'gemini', 'perplexity')),
	CONSTRAINT "seo_llm_task_status_ck" CHECK ("seo_llm_task"."status" in ('pendiente', 'enviada', 'terminada', 'fallida', 'cancelada')),
	CONSTRAINT "seo_llm_task_answer_ck" CHECK ("seo_llm_task"."answer" is null or char_length("seo_llm_task"."answer") <= 20000),
	CONSTRAINT "seo_llm_task_model_ck" CHECK ("seo_llm_task"."model" is null or char_length("seo_llm_task"."model") <= 100),
	CONSTRAINT "seo_llm_task_cost_ck" CHECK ("seo_llm_task"."cost_usd" >= 0)
);
--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" DROP CONSTRAINT "seo_cost_ledger_kind_ck";--> statement-breakpoint
ALTER TABLE "workspace_setting" ALTER COLUMN "seo_monthly_budget_usd" SET DEFAULT '40';--> statement-breakpoint
ALTER TABLE "seo_site_setting" ADD COLUMN "llm_providers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_competitor" ADD CONSTRAINT "seo_competitor_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_competitor" ADD CONSTRAINT "seo_competitor_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_competitor_ranking" ADD CONSTRAINT "seo_competitor_ranking_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_competitor_ranking" ADD CONSTRAINT "seo_competitor_ranking_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_competitor_ranking" ADD CONSTRAINT "seo_competitor_ranking_competitor_fk" FOREIGN KEY ("competitor_id","workspace_id") REFERENCES "public"."seo_competitor"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_keyword_research" ADD CONSTRAINT "seo_keyword_research_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_keyword_research" ADD CONSTRAINT "seo_keyword_research_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_keyword_research" ADD CONSTRAINT "seo_keyword_research_promoted_fk" FOREIGN KEY ("promoted_keyword_id","workspace_id") REFERENCES "public"."seo_keyword"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_mention" ADD CONSTRAINT "seo_llm_mention_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_mention" ADD CONSTRAINT "seo_llm_mention_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_mention" ADD CONSTRAINT "seo_llm_mention_task_fk" FOREIGN KEY ("task_id","workspace_id") REFERENCES "public"."seo_llm_task"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_mention" ADD CONSTRAINT "seo_llm_mention_question_fk" FOREIGN KEY ("question_id","workspace_id") REFERENCES "public"."seo_llm_question"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_question" ADD CONSTRAINT "seo_llm_question_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_question" ADD CONSTRAINT "seo_llm_question_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_question" ADD CONSTRAINT "seo_llm_question_keyword_fk" FOREIGN KEY ("keyword_id","workspace_id") REFERENCES "public"."seo_keyword"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_task" ADD CONSTRAINT "seo_llm_task_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_task" ADD CONSTRAINT "seo_llm_task_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_llm_task" ADD CONSTRAINT "seo_llm_task_question_fk" FOREIGN KEY ("question_id","workspace_id") REFERENCES "public"."seo_llm_question"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_competitor_site_idx" ON "seo_competitor" USING btree ("workspace_id","site_id","active");--> statement-breakpoint
CREATE INDEX "seo_competitor_ranking_site_week_idx" ON "seo_competitor_ranking" USING btree ("workspace_id","site_id","week_start");--> statement-breakpoint
CREATE INDEX "seo_keyword_research_site_idx" ON "seo_keyword_research" USING btree ("workspace_id","site_id","researched_at");--> statement-breakpoint
CREATE INDEX "seo_keyword_research_run_idx" ON "seo_keyword_research" USING btree ("workspace_id","run_id");--> statement-breakpoint
CREATE INDEX "seo_llm_mention_site_idx" ON "seo_llm_mention" USING btree ("workspace_id","site_id","week_start");--> statement-breakpoint
CREATE INDEX "seo_llm_question_site_idx" ON "seo_llm_question" USING btree ("workspace_id","site_id","active");--> statement-breakpoint
CREATE INDEX "seo_llm_task_site_week_idx" ON "seo_llm_task" USING btree ("workspace_id","site_id","week_start","status");--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" ADD CONSTRAINT "seo_cost_ledger_kind_ck" CHECK ("seo_cost_ledger"."kind" in ('posiciones', 'auditoria', 'investigacion', 'competidores', 'llm'));--> statement-breakpoint
ALTER TABLE "seo_site_setting" ADD CONSTRAINT "seo_site_setting_llm_providers_ck" CHECK (jsonb_typeof("seo_site_setting"."llm_providers") = 'array'
          and jsonb_array_length("seo_site_setting"."llm_providers") <= 3
          and "seo_site_setting"."llm_providers" <@ '["chat_gpt","claude","gemini","perplexity"]'::jsonb);