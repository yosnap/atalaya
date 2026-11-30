CREATE TABLE "registration_state" (
	"id" text PRIMARY KEY NOT NULL,
	"first_email" text NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registration_state_id_check" CHECK ("registration_state"."id" = 'registro')
);
--> statement-breakpoint
CREATE TABLE "workspace_api_key" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "workspace_api_key_hash_check" CHECK ("workspace_api_key"."key_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "workspace_api_key_prefix_check" CHECK (char_length("workspace_api_key"."prefix") = 8),
	CONSTRAINT "workspace_api_key_scopes_check" CHECK (cardinality("workspace_api_key"."scopes") > 0 and "workspace_api_key"."scopes" <@ array['lectura', 'escritura:nucleo', 'escritura:seo', 'escritura:campanas', 'escritura:analiticas']::text[])
);
--> statement-breakpoint
ALTER TABLE "workspace_api_key" ADD CONSTRAINT "workspace_api_key_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_api_key" ADD CONSTRAINT "workspace_api_key_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_api_key_hash_idx" ON "workspace_api_key" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "workspace_api_key_workspace_idx" ON "workspace_api_key" USING btree ("workspace_id");