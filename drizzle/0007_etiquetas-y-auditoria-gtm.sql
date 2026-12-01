CREATE TABLE "gtm_finding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"code" text NOT NULL,
	"element" text NOT NULL,
	"element_name" text,
	"severity" text NOT NULL,
	"first_detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "gtm_finding_code_ck" CHECK ("gtm_finding"."code" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "gtm_finding_severity_ck" CHECK ("gtm_finding"."severity" in ('info', 'aviso', 'alto')),
	CONSTRAINT "gtm_finding_element_ck" CHECK (char_length("gtm_finding"."element") between 1 and 200),
	CONSTRAINT "gtm_finding_name_ck" CHECK ("gtm_finding"."element_name" is null or (char_length("gtm_finding"."element_name") <= 200 and "gtm_finding"."element_name" !~ '[\r\n]'))
);
--> statement-breakpoint
CREATE TABLE "site_key_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_key_page_url_ck" CHECK (char_length("site_key_page"."url") between 1 and 2048)
);
--> statement-breakpoint
CREATE TABLE "tag_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"url" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"http_status" integer,
	"duration_ms" integer,
	"findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mode" text NOT NULL,
	CONSTRAINT "tag_check_mode_ck" CHECK ("tag_check"."mode" in ('html', 'navegador')),
	CONSTRAINT "tag_check_url_ck" CHECK (char_length("tag_check"."url") between 1 and 2048),
	CONSTRAINT "tag_check_numbers_ck" CHECK (("tag_check"."http_status" is null or "tag_check"."http_status" between 100 and 599) and ("tag_check"."duration_ms" is null or "tag_check"."duration_ms" >= 0))
);
--> statement-breakpoint
ALTER TABLE "gtm_finding" ADD CONSTRAINT "gtm_finding_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gtm_finding" ADD CONSTRAINT "gtm_finding_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_key_page" ADD CONSTRAINT "site_key_page_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_key_page" ADD CONSTRAINT "site_key_page_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag_check" ADD CONSTRAINT "tag_check_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag_check" ADD CONSTRAINT "tag_check_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gtm_finding_identity_uq" ON "gtm_finding" USING btree ("site_id","code","element");--> statement-breakpoint
CREATE INDEX "gtm_finding_site_open_idx" ON "gtm_finding" USING btree ("workspace_id","site_id","resolved");--> statement-breakpoint
CREATE UNIQUE INDEX "site_key_page_url_uq" ON "site_key_page" USING btree ("site_id","url");--> statement-breakpoint
CREATE INDEX "tag_check_site_idx" ON "tag_check" USING btree ("workspace_id","site_id","checked_at");