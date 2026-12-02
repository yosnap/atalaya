ALTER TABLE "alert_event" DROP CONSTRAINT "alert_event_code_ck";--> statement-breakpoint
ALTER TABLE "alert_rule" DROP CONSTRAINT "alert_rule_kind_ck";--> statement-breakpoint
ALTER TABLE "alert_rule" DROP CONSTRAINT "alert_rule_shape_ck";--> statement-breakpoint
ALTER TABLE "alert_rule" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_campaign_fk" FOREIGN KEY ("campaign_id","workspace_id") REFERENCES "public"."ad_campaign"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_event" ADD CONSTRAINT "alert_event_code_ck" CHECK ("alert_event"."code" in ('umbral_superado', 'umbral_no_alcanzado', 'variacion_sube', 'variacion_baja', 'objetivo_no_cumplido', 'fuente_desfasada', 'zona_horaria_cambiada', 'token_por_caducar'));--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_token_ck" CHECK ("alert_rule"."kind" <> 'token_por_caducar' or "alert_rule"."source" in ('google_ads', 'meta_ads', 'tiktok_ads'));--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_campaign_ck" CHECK ("alert_rule"."campaign_id" is null or "alert_rule"."source" in ('google_ads', 'meta_ads', 'tiktok_ads'));--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_kind_ck" CHECK ("alert_rule"."kind" in ('umbral', 'variacion', 'meta', 'fuente_desfasada', 'zona_horaria', 'token_por_caducar'));--> statement-breakpoint
ALTER TABLE "alert_rule" ADD CONSTRAINT "alert_rule_shape_ck" CHECK ((
        ("alert_rule"."kind" = 'umbral' and not "alert_rule"."builtin" and "alert_rule"."source" is not null and "alert_rule"."metric" is not null and "alert_rule"."operator" is not null and "alert_rule"."threshold" is not null
          and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null and "alert_rule"."goal_id" is null)
        or ("alert_rule"."kind" = 'variacion' and not "alert_rule"."builtin" and "alert_rule"."source" is not null and "alert_rule"."metric" is not null and "alert_rule"."direction" is not null and "alert_rule"."percent" is not null and "alert_rule"."window_days" is not null
          and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."goal_id" is null and "alert_rule"."campaign_id" is null)
        or ("alert_rule"."kind" = 'meta' and not "alert_rule"."builtin" and "alert_rule"."goal_id" is not null
          and "alert_rule"."source" is null and "alert_rule"."metric" is null and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null and "alert_rule"."campaign_id" is null)
        or ("alert_rule"."kind" in ('fuente_desfasada', 'zona_horaria', 'token_por_caducar') and "alert_rule"."builtin" and "alert_rule"."source" is not null
          and "alert_rule"."metric" is null and "alert_rule"."operator" is null and "alert_rule"."threshold" is null and "alert_rule"."direction" is null and "alert_rule"."percent" is null and "alert_rule"."window_days" is null and "alert_rule"."goal_id" is null and "alert_rule"."campaign_id" is null)
      ));