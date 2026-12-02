CREATE TABLE "ad_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"provider_account_id" uuid NOT NULL,
	"site_id" uuid,
	"platform" text NOT NULL,
	"external_id" text NOT NULL,
	"login_customer_id" text,
	"display_name" text,
	"currency_code" text NOT NULL,
	"time_zone" text NOT NULL,
	"status" text DEFAULT 'activa' NOT NULL,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_account_workspace_platform_external_uq" UNIQUE("workspace_id","platform","external_id"),
	CONSTRAINT "ad_account_site_platform_uq" UNIQUE("site_id","platform"),
	CONSTRAINT "ad_account_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "ad_account_platform_ck" CHECK ("ad_account"."platform" in ('google_ads', 'meta_ads', 'tiktok_ads')),
	CONSTRAINT "ad_account_status_ck" CHECK ("ad_account"."status" in ('activa', 'sin_acceso', 'retirada')),
	CONSTRAINT "ad_account_currency_ck" CHECK ("ad_account"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ad_account_time_zone_ck" CHECK (length("ad_account"."time_zone") between 1 and 64),
	CONSTRAINT "ad_account_external_id_ck" CHECK (("ad_account"."platform" = 'google_ads' and "ad_account"."external_id" ~ '^[0-9]{10}$')
        or ("ad_account"."platform" = 'meta_ads' and "ad_account"."external_id" ~ '^act_[0-9]{1,20}$')
        or ("ad_account"."platform" = 'tiktok_ads' and "ad_account"."external_id" ~ '^[0-9]{1,24}$')),
	CONSTRAINT "ad_account_login_customer_ck" CHECK ("ad_account"."login_customer_id" is null or "ad_account"."login_customer_id" ~ '^[0-9]{10}$'),
	CONSTRAINT "ad_account_display_name_ck" CHECK ("ad_account"."display_name" is null or length("ad_account"."display_name") <= 300)
);
--> statement-breakpoint
CREATE TABLE "ad_campaign" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"ad_account_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'otra' NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_campaign_account_external_uq" UNIQUE("ad_account_id","external_id"),
	CONSTRAINT "ad_campaign_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "ad_campaign_status_ck" CHECK ("ad_campaign"."status" in ('activa', 'pausada', 'terminada', 'otra')),
	CONSTRAINT "ad_campaign_name_ck" CHECK (length("ad_campaign"."name") <= 300),
	CONSTRAINT "ad_campaign_external_id_ck" CHECK (length("ad_campaign"."external_id") between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "fx_rate_daily" (
	"rate_date" date NOT NULL,
	"currency_code" text NOT NULL,
	"eur_rate" numeric(18, 8) NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rate_daily_uq" UNIQUE("rate_date","currency_code"),
	CONSTRAINT "fx_rate_daily_currency_ck" CHECK ("fx_rate_daily"."currency_code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "fx_rate_daily_rate_ck" CHECK ("fx_rate_daily"."eur_rate" > 0)
);
--> statement-breakpoint
ALTER TABLE "provider_account" DROP CONSTRAINT "provider_account_provider_ck";--> statement-breakpoint
ALTER TABLE "provider_account" ADD COLUMN "token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_account" ADD CONSTRAINT "ad_account_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_account" ADD CONSTRAINT "ad_account_provider_account_fk" FOREIGN KEY ("provider_account_id","workspace_id") REFERENCES "public"."provider_account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_account" ADD CONSTRAINT "ad_account_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaign" ADD CONSTRAINT "ad_campaign_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaign" ADD CONSTRAINT "ad_campaign_account_fk" FOREIGN KEY ("ad_account_id","workspace_id") REFERENCES "public"."ad_account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_account_workspace_idx" ON "ad_account" USING btree ("workspace_id","platform");--> statement-breakpoint
CREATE INDEX "ad_campaign_workspace_account_idx" ON "ad_campaign" USING btree ("workspace_id","ad_account_id");--> statement-breakpoint
ALTER TABLE "provider_account" ADD CONSTRAINT "provider_account_provider_ck" CHECK ("provider_account"."provider" in ('google', 'crmdev', 'dataforseo', 'meta', 'tiktok'));