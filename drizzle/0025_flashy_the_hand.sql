CREATE TABLE "collaborator_invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"email" text NOT NULL,
	"permissions" text[] NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collaborator_invitation_token_uq" UNIQUE("token_hash"),
	CONSTRAINT "collaborator_invitation_permissions_ck" CHECK ("collaborator_invitation"."permissions" <@ array['asesor','informes','historial']::text[] and array_length("collaborator_invitation"."permissions", 1) between 1 and 3),
	CONSTRAINT "collaborator_invitation_email_ck" CHECK ("collaborator_invitation"."email" ~ '^[^@[:space:]]+@[^@[:space:]]+.[^@[:space:]]+$')
);
--> statement-breakpoint
CREATE TABLE "site_collaborator" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" text NOT NULL,
	"site_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"permissions" text[] NOT NULL,
	"state" text DEFAULT 'activo' NOT NULL,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "site_collaborator_scope_uq" UNIQUE("site_id","user_id"),
	CONSTRAINT "site_collaborator_permissions_ck" CHECK ("site_collaborator"."permissions" <@ array['asesor','informes','historial']::text[] and array_length("site_collaborator"."permissions", 1) between 1 and 3),
	CONSTRAINT "site_collaborator_state_ck" CHECK ("site_collaborator"."state" in ('activo','revocado')),
	CONSTRAINT "site_collaborator_revoked_ck" CHECK (("site_collaborator"."state" = 'revocado') = ("site_collaborator"."revoked_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "collaborator_invitation" ADD CONSTRAINT "collaborator_invitation_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaborator_invitation" ADD CONSTRAINT "collaborator_invitation_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_collaborator" ADD CONSTRAINT "site_collaborator_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_collaborator" ADD CONSTRAINT "site_collaborator_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_collaborator" ADD CONSTRAINT "site_collaborator_site_fk" FOREIGN KEY ("site_id","workspace_id") REFERENCES "public"."site"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collaborator_invitation_site_idx" ON "collaborator_invitation" USING btree ("workspace_id","site_id","created_at");--> statement-breakpoint
CREATE INDEX "site_collaborator_user_idx" ON "site_collaborator" USING btree ("user_id","state");--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_org_user_uq" UNIQUE("organization_id","user_id");