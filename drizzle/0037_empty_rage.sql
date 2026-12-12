ALTER TABLE "cwv_url_reading" ADD COLUMN "attempts" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cwv_url_reading" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "cwv_url_reading" ADD COLUMN "permanent" boolean DEFAULT false NOT NULL;