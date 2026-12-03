CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"ad_account_id" uuid,
	"platform" text NOT NULL,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_id" text NOT NULL,
	"result" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pending_action_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_platform_ck" CHECK ("audit_log"."platform" in ('google_ads', 'meta', 'gtm')),
	CONSTRAINT "audit_log_action_ck" CHECK ("audit_log"."action" in ('pausar', 'reactivar', 'presupuesto', 'publicar_version')),
	CONSTRAINT "audit_log_actor_kind_ck" CHECK ("audit_log"."actor_kind" in ('usuario', 'clave')),
	CONSTRAINT "audit_log_result_ck" CHECK ("audit_log"."result" in ('ok', 'error', 'dudosa')),
	CONSTRAINT "audit_log_target_ck" CHECK (char_length("audit_log"."target") between 1 and 256),
	CONSTRAINT "audit_log_payload_ck" CHECK (jsonb_typeof("audit_log"."before") = 'object' and jsonb_typeof("audit_log"."after") = 'object' and pg_column_size("audit_log"."before") + pg_column_size("audit_log"."after") + pg_column_size("audit_log"."detail") <= 32768)
);
--> statement-breakpoint
CREATE TABLE "pending_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"ad_account_id" uuid,
	"provider_account_id" uuid,
	"connection_id" uuid,
	"platform" text NOT NULL,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"payload" jsonb NOT NULL,
	"snapshot_hash" text NOT NULL,
	"state" text DEFAULT 'pendiente' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"used_by" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pending_action_id_ws_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "pending_action_platform_ck" CHECK ("pending_action"."platform" in ('google_ads', 'meta', 'gtm')),
	CONSTRAINT "pending_action_action_ck" CHECK ("pending_action"."action" in ('pausar', 'reactivar', 'presupuesto', 'publicar_version')),
	CONSTRAINT "pending_action_state_ck" CHECK ("pending_action"."state" in ('pendiente', 'aplicando', 'aplicada', 'fallida', 'dudosa')),
	CONSTRAINT "pending_action_attempts_ck" CHECK ("pending_action"."attempts" >= 0),
	CONSTRAINT "pending_action_target_ck" CHECK (char_length("pending_action"."target") between 1 and 256),
	CONSTRAINT "pending_action_snapshot_ck" CHECK (char_length("pending_action"."snapshot_hash") between 8 and 128),
	CONSTRAINT "pending_action_payload_ck" CHECK (jsonb_typeof("pending_action"."payload") = 'object' and pg_column_size("pending_action"."payload") <= 16384),
	CONSTRAINT "pending_action_expires_ck" CHECK ("pending_action"."expires_at" > "pending_action"."created_at")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_action" ADD CONSTRAINT "pending_action_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_action" ADD CONSTRAINT "pending_action_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_action" ADD CONSTRAINT "pending_action_account_fk" FOREIGN KEY ("ad_account_id","workspace_id") REFERENCES "public"."ad_account"("id","workspace_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_site_idx" ON "audit_log" USING btree ("workspace_id","site_id","created_at");--> statement-breakpoint
CREATE INDEX "pending_action_site_idx" ON "pending_action" USING btree ("workspace_id","site_id","created_at");--> statement-breakpoint
CREATE INDEX "pending_action_pendientes_idx" ON "pending_action" USING btree ("workspace_id","state","expires_at");