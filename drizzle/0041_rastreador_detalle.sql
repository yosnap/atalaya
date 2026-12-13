CREATE TABLE "seo_audit_check_count" (
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"check_code" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "seo_audit_check_count_audit_id_check_code_pk" PRIMARY KEY("audit_id","check_code"),
	CONSTRAINT "seo_audit_check_count_ck" CHECK ("seo_audit_check_count"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "seo_image" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"url" text NOT NULL,
	"scope" text NOT NULL,
	"format" text,
	"uses" integer DEFAULT 1 NOT NULL,
	"size_bytes" bigint,
	"status_code" integer,
	"is_broken" boolean DEFAULT false NOT NULL,
	"missing_alt_uses" integer DEFAULT 0 NOT NULL,
	"width" integer,
	"height" integer,
	CONSTRAINT "seo_image_values_ck" CHECK (char_length("seo_image"."url") <= 2048 and "seo_image"."uses" >= 1)
);
--> statement-breakpoint
CREATE TABLE "seo_image_source" (
	"image_id" uuid NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"page_url" text NOT NULL,
	"alt" text,
	CONSTRAINT "seo_image_source_image_id_position_pk" PRIMARY KEY("image_id","position"),
	CONSTRAINT "seo_image_source_values_ck" CHECK (char_length("seo_image_source"."page_url") <= 2048 and ("seo_image_source"."alt" is null or char_length("seo_image_source"."alt") <= 300))
);
--> statement-breakpoint
CREATE TABLE "seo_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"url" text NOT NULL,
	"kind" text DEFAULT 'enlace' NOT NULL,
	"scope" text NOT NULL,
	"scheme" text DEFAULT 'https' NOT NULL,
	"uses" integer DEFAULT 1 NOT NULL,
	"dofollow" boolean DEFAULT true NOT NULL,
	"nofollow_uses" integer DEFAULT 0 NOT NULL,
	"empty_anchor_uses" integer DEFAULT 0 NOT NULL,
	"is_broken" boolean DEFAULT false NOT NULL,
	"status_code" integer,
	CONSTRAINT "seo_link_values_ck" CHECK (char_length("seo_link"."url") <= 2048 and "seo_link"."uses" >= 1)
);
--> statement-breakpoint
CREATE TABLE "seo_link_source" (
	"link_id" uuid NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"page_url" text NOT NULL,
	"anchor" text,
	"nofollow" boolean DEFAULT false NOT NULL,
	CONSTRAINT "seo_link_source_link_id_position_pk" PRIMARY KEY("link_id","position"),
	CONSTRAINT "seo_link_source_values_ck" CHECK (char_length("seo_link_source"."page_url") <= 2048 and ("seo_link_source"."anchor" is null or char_length("seo_link_source"."anchor") <= 300))
);
--> statement-breakpoint
CREATE TABLE "seo_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"audit_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"url" text NOT NULL,
	"final_url" text,
	"status_code" integer,
	"resource_type" text,
	"response_ms" integer,
	"size_bytes" bigint,
	"words" integer,
	"click_depth" integer,
	"title" text,
	"title_length" integer,
	"description" text,
	"description_length" integer,
	"h1_count" integer DEFAULT 0 NOT NULL,
	"h1_text" text,
	"h2_count" integer DEFAULT 0 NOT NULL,
	"canonical_state" text DEFAULT 'ninguna' NOT NULL,
	"canonical_url" text,
	"has_schema" boolean DEFAULT false NOT NULL,
	"og_complete" boolean DEFAULT false NOT NULL,
	"twitter_complete" boolean DEFAULT false NOT NULL,
	"internal_links_out" integer DEFAULT 0 NOT NULL,
	"external_links_out" integer DEFAULT 0 NOT NULL,
	"inbound_links" integer DEFAULT 0 NOT NULL,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "seo_page_values_ck" CHECK (char_length("seo_page"."url") <= 2048 and ("seo_page"."title" is null or char_length("seo_page"."title") <= 500) and ("seo_page"."description" is null or char_length("seo_page"."description") <= 1000))
);
--> statement-breakpoint
ALTER TABLE "seo_audit" ADD COLUMN "links_truncados" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD COLUMN "imagenes_truncadas" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD COLUMN "apariciones_truncadas" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD COLUMN "detalle_guardado_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seo_audit" ADD COLUMN "detalle_incompleto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_audit_check_count" ADD CONSTRAINT "seo_audit_check_count_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_audit_check_count" ADD CONSTRAINT "seo_audit_check_count_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_audit_check_count" ADD CONSTRAINT "seo_audit_check_count_audit_fk" FOREIGN KEY ("audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image" ADD CONSTRAINT "seo_image_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image" ADD CONSTRAINT "seo_image_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image" ADD CONSTRAINT "seo_image_audit_fk" FOREIGN KEY ("audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image_source" ADD CONSTRAINT "seo_image_source_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image_source" ADD CONSTRAINT "seo_image_source_image_fk" FOREIGN KEY ("image_id") REFERENCES "public"."seo_image"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_image_source" ADD CONSTRAINT "seo_image_source_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link" ADD CONSTRAINT "seo_link_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link" ADD CONSTRAINT "seo_link_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link" ADD CONSTRAINT "seo_link_audit_fk" FOREIGN KEY ("audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link_source" ADD CONSTRAINT "seo_link_source_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link_source" ADD CONSTRAINT "seo_link_source_link_fk" FOREIGN KEY ("link_id") REFERENCES "public"."seo_link"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_link_source" ADD CONSTRAINT "seo_link_source_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_page" ADD CONSTRAINT "seo_page_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_page" ADD CONSTRAINT "seo_page_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_page" ADD CONSTRAINT "seo_page_audit_fk" FOREIGN KEY ("audit_id","workspace_id") REFERENCES "public"."seo_audit"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_image_audit_idx" ON "seo_image" USING btree ("workspace_id","site_id","audit_id","scope");--> statement-breakpoint
CREATE INDEX "seo_image_source_audit_idx" ON "seo_image_source" USING btree ("workspace_id","site_id","audit_id","page_url");--> statement-breakpoint
CREATE INDEX "seo_link_audit_idx" ON "seo_link" USING btree ("workspace_id","site_id","audit_id","scope");--> statement-breakpoint
CREATE INDEX "seo_link_audit_broken_idx" ON "seo_link" USING btree ("workspace_id","site_id","audit_id","is_broken");--> statement-breakpoint
CREATE INDEX "seo_link_audit_url_idx" ON "seo_link" USING btree ("workspace_id","site_id","audit_id","url");--> statement-breakpoint
CREATE INDEX "seo_link_source_audit_idx" ON "seo_link_source" USING btree ("workspace_id","site_id","audit_id","page_url");--> statement-breakpoint
CREATE INDEX "seo_page_audit_idx" ON "seo_page" USING btree ("workspace_id","site_id","audit_id","position");--> statement-breakpoint
CREATE INDEX "seo_page_audit_url_idx" ON "seo_page" USING btree ("workspace_id","site_id","audit_id","url");--> statement-breakpoint
CREATE INDEX "seo_page_audit_status_idx" ON "seo_page" USING btree ("workspace_id","site_id","audit_id","status_code");