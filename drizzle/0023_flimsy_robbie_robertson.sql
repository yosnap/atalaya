ALTER TABLE "seo_issue" DROP CONSTRAINT "seo_issue_status_ck";--> statement-breakpoint
ALTER TABLE "seo_issue" ADD COLUMN "resolved_by" text;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD COLUMN "ignored_by" text;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD COLUMN "ignored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_ignored_by_user_id_fk" FOREIGN KEY ("ignored_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_issue" ADD CONSTRAINT "seo_issue_status_ck" CHECK ("seo_issue"."status" in ('abierto', 'resuelto', 'ignorado'));