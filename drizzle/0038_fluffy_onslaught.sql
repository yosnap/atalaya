CREATE TABLE "seo_url_index_status" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"url" text NOT NULL,
	"verdict" text,
	"coverage_state" text,
	"indexed" boolean,
	"requested_at" timestamp with time zone,
	"inspected_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_url_index_status_url_ck" CHECK (char_length("seo_url_index_status"."url") between 1 and 2048),
	CONSTRAINT "seo_url_index_status_texts_ck" CHECK (("seo_url_index_status"."verdict" is null or char_length("seo_url_index_status"."verdict") <= 50) and ("seo_url_index_status"."coverage_state" is null or char_length("seo_url_index_status"."coverage_state") <= 300)),
	CONSTRAINT "seo_url_index_status_attempts_ck" CHECK ("seo_url_index_status"."attempts" >= 0 and ("seo_url_index_status"."last_error" is null or char_length("seo_url_index_status"."last_error") <= 300))
);
--> statement-breakpoint
ALTER TABLE "seo_keyword" ALTER COLUMN "device" SET DEFAULT 'escritorio';--> statement-breakpoint
ALTER TABLE "seo_url_index_status" ADD CONSTRAINT "seo_url_index_status_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_url_index_status" ADD CONSTRAINT "seo_url_index_status_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seo_url_index_status_url_uq" ON "seo_url_index_status" USING btree ("site_id","url");--> statement-breakpoint
CREATE INDEX "seo_url_index_status_site_idx" ON "seo_url_index_status" USING btree ("workspace_id","site_id");