CREATE TABLE "alert_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"state" text DEFAULT 'abierta' NOT NULL,
	"code" text NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"period_evaluated" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"seen_at" timestamp with time zone,
	CONSTRAINT "alert_event_rule_period_uq" UNIQUE("rule_id","period_evaluated"),
	CONSTRAINT "alert_event_state_ck" CHECK ("alert_event"."state" in ('abierta', 'resuelta')),
	CONSTRAINT "alert_event_code_ck" CHECK ("alert_event"."code" in ('umbral_superado', 'umbral_no_alcanzado', 'variacion_sube', 'variacion_baja', 'objetivo_no_cumplido', 'fuente_desfasada', 'zona_horaria_cambiada')),
	CONSTRAINT "alert_event_values_ck" CHECK (jsonb_typeof("alert_event"."values") = 'object'),
	CONSTRAINT "alert_event_resolved_ck" CHECK (("alert_event"."state" = 'resuelta') = ("alert_event"."resolved_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "alert_rule" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"builtin" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'activa' NOT NULL,
	"source" text,
	"metric" text,
	"operator" text,
	"threshold" double precision,
	"direction" text,
	"percent" double precision,
	"window_days" integer,
	"goal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_rule_id_scope_uq" UNIQUE("id","workspace_id","site_id"),
	CONSTRAINT "alert_rule_kind_ck" CHECK ("alert_rule"."kind" in ('umbral', 'variacion', 'meta', 'fuente_desfasada', 'zona_horaria')),
	CONSTRAINT "alert_rule_state_ck" CHECK ("alert_rule"."state" in ('activa', 'pausada', 'archivada')),
	CONSTRAINT "alert_rule_source_ck" CHECK ("alert_rule"."source" is null or "alert_rule"."source" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "alert_rule_metric_ck" CHECK ("alert_rule"."metric" is null or "alert_rule"."metric" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "alert_rule_operator_ck" CHECK ("alert_rule"."operator" is null or "alert_rule"."operator" in ('mayor', 'menor')),
	CONSTRAINT "alert_rule_direction_ck" CHECK ("alert_rule"."direction" is null or "alert_rule"."direction" in ('sube', 'baja')),
	CONSTRAINT "alert_rule_numbers_ck" CHECK (("alert_rule"."threshold" is null or abs("alert_rule"."threshold") < 1e15) and ("alert_rule"."percent" is null or ("alert_rule"."percent" >= 1 and "alert_rule"."percent" <= 1000)) and ("alert_rule"."window_days" is null or "alert_rule"."window_days" in (7, 28))),
	CONSTRAINT "alert_rule_shape_ck" CHECK ((
        ("alert_rule"."kind" = 'umbral' and not "alert_rule"."builtin" and "alert_rule"."source" is not null and "alert_rule"."metric" is not null and "alert_rule"."operator" is not null and "alert_rule"."threshold" is not null
          and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null and "alert_rule"."goal_id" is null)
        or ("alert_rule"."kind" = 'variacion' and not "alert_rule"."builtin" and "alert_rule"."source" is not null and "alert_rule"."metric" is not null and "alert_rule"."direction" is not null and "alert_rule"."percent" is not null and "alert_rule"."window_days" is not null
          and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."goal_id" is null)
        or ("alert_rule"."kind" = 'meta' and not "alert_rule"."builtin" and "alert_rule"."goal_id" is not null
          and "alert_rule"."source" is null and "alert_rule"."metric" is null and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null)
        or ("alert_rule"."kind" in ('fuente_desfasada', 'zona_horaria') and "alert_rule"."builtin" and "alert_rule"."source" is not null
          and "alert_rule"."metric" is null and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null and "alert_rule"."goal_id" is null)
      )),
	CONSTRAINT "alert_rule_timezone_ck" CHECK ("alert_rule"."kind" <> 'zona_horaria' or "alert_rule"."source" = 'ga4')
);
--> statement-breakpoint
CREATE TABLE "annotation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"date" date NOT NULL,
	"text" text NOT NULL,
	"kind" text DEFAULT 'manual' NOT NULL,
	"state" text DEFAULT 'activa' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "annotation_kind_ck" CHECK ("annotation"."kind" in ('manual')),
	CONSTRAINT "annotation_state_ck" CHECK ("annotation"."state" in ('activa', 'archivada')),
	CONSTRAINT "annotation_text_ck" CHECK (char_length("annotation"."text") between 1 and 500 and "annotation"."text" !~ '[\r\n]')
);
--> statement-breakpoint
CREATE TABLE "goal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"source" text NOT NULL,
	"metric" text NOT NULL,
	"aggregation" text NOT NULL,
	"period" text NOT NULL,
	"direction" text NOT NULL,
	"target" double precision NOT NULL,
	"state" text DEFAULT 'activo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_id_workspace_uq" UNIQUE("id","workspace_id"),
	CONSTRAINT "goal_source_ck" CHECK ("goal"."source" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "goal_metric_ck" CHECK ("goal"."metric" ~ '^[a-z][a-z0-9_]{1,63}$'),
	CONSTRAINT "goal_aggregation_ck" CHECK ("goal"."aggregation" in ('suma', 'media')),
	CONSTRAINT "goal_period_ck" CHECK ("goal"."period" in ('dia', 'semana', 'mes')),
	CONSTRAINT "goal_direction_ck" CHECK ("goal"."direction" in ('minimo', 'maximo')),
	CONSTRAINT "goal_state_ck" CHECK ("goal"."state" in ('activo', 'archivado')),
	CONSTRAINT "goal_target_ck" CHECK ("goal"."target" >= 0 and "goal"."target" < 1e15)
);
--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_rule_fk" FOREIGN KEY ("rule_id","workspace_id","site_id") REFERENCES "public"."alert_rule"("id","workspace_id","site_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_goal_fk" FOREIGN KEY ("goal_id","workspace_id") REFERENCES "public"."goal"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "annotation" ADD CONSTRAINT "annotation_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "annotation" ADD CONSTRAINT "annotation_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_event_site_idx" ON "alert_event" USING btree ("workspace_id","site_id","created_at");--> statement-breakpoint
CREATE INDEX "alert_event_unseen_idx" ON "alert_event" USING btree ("workspace_id","site_id") WHERE "alert_event"."seen_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "alert_rule_builtin_uq" ON "alert_rule" USING btree ("site_id","kind","source") WHERE "alert_rule"."builtin";--> statement-breakpoint
CREATE UNIQUE INDEX "alert_rule_goal_uq" ON "alert_rule" USING btree ("goal_id") WHERE "alert_rule"."goal_id" is not null;--> statement-breakpoint
CREATE INDEX "alert_rule_site_idx" ON "alert_rule" USING btree ("workspace_id","site_id","state");--> statement-breakpoint
CREATE INDEX "annotation_site_date_idx" ON "annotation" USING btree ("workspace_id","site_id","date");--> statement-breakpoint
CREATE INDEX "goal_site_idx" ON "goal" USING btree ("workspace_id","site_id","state");--> statement-breakpoint
-- Reglas incorporadas de las webs ya existentes (las webs nuevas las crea el repositorio de webs al darlas de alta).
INSERT INTO "alert_rule" ("workspace_id", "site_id", "kind", "builtin", "source")
SELECT s."workspace_id", s."id", 'fuente_desfasada', true, f."source"
FROM "site" s CROSS JOIN (VALUES ('ga4'), ('search_console'), ('cloudflare'), ('clarity')) AS f("source")
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "alert_rule" ("workspace_id", "site_id", "kind", "builtin", "source")
SELECT s."workspace_id", s."id", 'zona_horaria', true, 'ga4'
FROM "site" s
ON CONFLICT DO NOTHING;
