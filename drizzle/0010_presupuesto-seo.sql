CREATE TABLE "seo_cost_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reference_id" text NOT NULL,
	"estimated_usd" numeric(12, 6) NOT NULL,
	"actual_usd" numeric(12, 6),
	"status" text DEFAULT 'reservado' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_cost_ledger_kind_ck" CHECK ("seo_cost_ledger"."kind" in ('posiciones', 'auditoria')),
	CONSTRAINT "seo_cost_ledger_status_ck" CHECK ("seo_cost_ledger"."status" in ('reservado', 'confirmado', 'liberado')),
	CONSTRAINT "seo_cost_ledger_amount_ck" CHECK ("seo_cost_ledger"."estimated_usd" >= 0 and ("seo_cost_ledger"."actual_usd" is null or "seo_cost_ledger"."actual_usd" >= 0))
);
--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "seo_monthly_budget_usd" numeric(10, 2) DEFAULT '10' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "dataforseo_balance_usd" numeric(12, 4);--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD COLUMN "dataforseo_balance_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" ADD CONSTRAINT "seo_cost_ledger_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_cost_ledger" ADD CONSTRAINT "seo_cost_ledger_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_cost_ledger_month_idx" ON "seo_cost_ledger" USING btree ("workspace_id","created_at");--> statement-breakpoint
ALTER TABLE "workspace_setting" ADD CONSTRAINT "workspace_setting_seo_budget_ck" CHECK ("workspace_setting"."seo_monthly_budget_usd" >= 0);