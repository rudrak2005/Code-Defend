CREATE TABLE "defense_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid,
	"repo_full_name" text NOT NULL,
	"pr_number" integer NOT NULL,
	"commit_sha" text NOT NULL,
	"mode" text NOT NULL,
	"complexity_score" integer DEFAULT 0 NOT NULL,
	"rubric_json" jsonb,
	"overall_score" integer,
	"passed" boolean DEFAULT false NOT NULL,
	"is_public_badge" boolean DEFAULT false NOT NULL,
	"duration_sec" integer,
	"ed25519_jws" text,
	"public_slug" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "defense_sessions_public_slug_unique" UNIQUE("public_slug"),
	CONSTRAINT "defense_sessions_mode_check" CHECK ("defense_sessions"."mode" IN ('voice', 'text'))
);
--> statement-breakpoint
CREATE TABLE "fsrs_concept_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"concept_tag" text NOT NULL,
	"stability" double precision DEFAULT 0 NOT NULL,
	"difficulty" double precision DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_members" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	CONSTRAINT "org_members_org_id_user_id_pk" PRIMARY KEY("org_id","user_id"),
	CONSTRAINT "org_members_role_check" CHECK ("org_members"."role" IN ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"github_installation_id" bigint NOT NULL,
	"org_login" text NOT NULL,
	"plan_tier" text DEFAULT 'free' NOT NULL,
	"seat_limit" integer DEFAULT 5 NOT NULL,
	"require_check_run" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_github_installation_id_unique" UNIQUE("github_installation_id")
);
--> statement-breakpoint
CREATE TABLE "security_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"event_type" text NOT NULL,
	"ip_hash" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"github_id" text NOT NULL,
	"username" text NOT NULL,
	"avatar_url" text,
	"plan_tier" text DEFAULT 'free' NOT NULL,
	"trial_credits" integer DEFAULT 3 NOT NULL,
	"age_18_confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_github_id_unique" UNIQUE("github_id")
);
--> statement-breakpoint
ALTER TABLE "defense_sessions" ADD CONSTRAINT "defense_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defense_sessions" ADD CONSTRAINT "defense_sessions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fsrs_concept_cards" ADD CONSTRAINT "fsrs_concept_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_audit_logs" ADD CONSTRAINT "security_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "defense_sessions_user_id_idx" ON "defense_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "defense_sessions_commit_sha_idx" ON "defense_sessions" USING btree ("commit_sha");--> statement-breakpoint
CREATE INDEX "defense_sessions_public_slug_idx" ON "defense_sessions" USING btree ("public_slug");--> statement-breakpoint
CREATE INDEX "defense_sessions_org_id_idx" ON "defense_sessions" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "fsrs_concept_cards_user_id_idx" ON "fsrs_concept_cards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "fsrs_concept_cards_user_due_idx" ON "fsrs_concept_cards" USING btree ("user_id","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "fsrs_concept_cards_user_tag_uniq" ON "fsrs_concept_cards" USING btree ("user_id","concept_tag");--> statement-breakpoint
CREATE INDEX "org_members_user_id_idx" ON "org_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "security_audit_logs_actor_id_idx" ON "security_audit_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "security_audit_logs_created_at_idx" ON "security_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "users_username_idx" ON "users" USING btree ("username");