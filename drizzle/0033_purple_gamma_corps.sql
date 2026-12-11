CREATE TABLE "user_ui_preference" (
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_ui_preference_user_id_key_pk" PRIMARY KEY("user_id","key"),
	CONSTRAINT "user_ui_preference_key_ck" CHECK ("user_ui_preference"."key" ~ '^[a-z][a-z0-9._-]{0,63}$'),
	CONSTRAINT "user_ui_preference_value_ck" CHECK (pg_column_size("user_ui_preference"."value") <= 2048)
);
--> statement-breakpoint
ALTER TABLE "user_ui_preference" ADD CONSTRAINT "user_ui_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;