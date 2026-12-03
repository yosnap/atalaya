CREATE TABLE "report_pdf" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"report_id" uuid NOT NULL,
	"range_key" text NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"pdf" "bytea",
	"error_code" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_pdf_range_uq" UNIQUE("report_id","range_key"),
	CONSTRAINT "report_pdf_status_ck" CHECK ("report_pdf"."status" in ('pendiente', 'generando', 'listo', 'fallido')),
	CONSTRAINT "report_pdf_bytes_ck" CHECK (("report_pdf"."status" = 'listo') = ("report_pdf"."pdf" is not null) and ("report_pdf"."pdf" is null or octet_length("report_pdf"."pdf") <= 10485760))
);
--> statement-breakpoint
ALTER TABLE "report_pdf" ADD CONSTRAINT "report_pdf_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_pdf" ADD CONSTRAINT "report_pdf_report_fk" FOREIGN KEY ("report_id","workspace_id") REFERENCES "public"."report"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_pdf_expires_idx" ON "report_pdf" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "report_pdf_status_idx" ON "report_pdf" USING btree ("status","created_at");