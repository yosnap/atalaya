DELETE FROM "seo_page" a USING "seo_page" b WHERE a."audit_id" = b."audit_id" AND a."url" = b."url" AND a."position" > b."position";--> statement-breakpoint
DROP INDEX "seo_page_audit_url_idx";--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "dup_title" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "dup_description" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "dup_h1" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "dup_canonical" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "seo_page" ADD COLUMN "sin_alt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "seo_page_audit_url_uq" ON "seo_page" USING btree ("workspace_id","site_id","audit_id","url");--> statement-breakpoint
UPDATE "seo_page" p SET
	"dup_title" = CASE WHEN coalesce(p."title", '') = '' THEN 0 ELSE (SELECT count(*) FROM "seo_page" q WHERE q."audit_id" = p."audit_id" AND q."title" = p."title") END,
	"dup_description" = CASE WHEN coalesce(p."description", '') = '' THEN 0 ELSE (SELECT count(*) FROM "seo_page" q WHERE q."audit_id" = p."audit_id" AND q."description" = p."description") END,
	"dup_h1" = CASE WHEN coalesce(p."h1_text", '') = '' THEN 0 ELSE (SELECT count(*) FROM "seo_page" q WHERE q."audit_id" = p."audit_id" AND q."h1_text" = p."h1_text") END,
	"dup_canonical" = CASE WHEN p."canonical_url" IS NULL THEN 0 ELSE (SELECT count(*) FROM "seo_page" q WHERE q."audit_id" = p."audit_id" AND q."canonical_url" = p."canonical_url") END,
	"sin_alt" = EXISTS (SELECT 1 FROM "seo_image_source" s WHERE s."audit_id" = p."audit_id" AND s."page_url" = p."url" AND coalesce(s."alt", '') = '');
