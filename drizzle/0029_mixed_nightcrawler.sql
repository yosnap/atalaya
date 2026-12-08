CREATE TABLE "seo_advisor_attachment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"thread_id" uuid,
	"message_id" uuid,
	"filename" text NOT NULL,
	"extension" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content" text NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seo_advisor_attachment_extension_ck" CHECK ("seo_advisor_attachment"."extension" in ('csv', 'txt', 'md', 'json')),
	CONSTRAINT "seo_advisor_attachment_size_ck" CHECK ("seo_advisor_attachment"."size_bytes" between 1 and 2097152),
	CONSTRAINT "seo_advisor_attachment_content_ck" CHECK (char_length("seo_advisor_attachment"."content") between 1 and 12000),
	CONSTRAINT "seo_advisor_attachment_binding_ck" CHECK (("seo_advisor_attachment"."thread_id" is null) = ("seo_advisor_attachment"."message_id" is null))
);
--> statement-breakpoint
ALTER TABLE "seo_advisor_message" ADD CONSTRAINT "seo_advisor_message_id_ws_uq" UNIQUE("id","workspace_id");
--> statement-breakpoint
ALTER TABLE "seo_advisor_attachment" ADD CONSTRAINT "seo_advisor_attachment_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_attachment" ADD CONSTRAINT "seo_advisor_attachment_thread_fk" FOREIGN KEY ("thread_id","workspace_id") REFERENCES "public"."seo_advisor_thread"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_advisor_attachment" ADD CONSTRAINT "seo_advisor_attachment_message_fk" FOREIGN KEY ("message_id","workspace_id") REFERENCES "public"."seo_advisor_message"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seo_advisor_attachment_ws_created_idx" ON "seo_advisor_attachment" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "seo_advisor_attachment_thread_idx" ON "seo_advisor_attachment" USING btree ("workspace_id","thread_id");--> statement-breakpoint
