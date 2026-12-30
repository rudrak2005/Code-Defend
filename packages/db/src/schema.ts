import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    githubId: text("github_id").notNull().unique(),
    username: text("username").notNull(),
    avatarUrl: text("avatar_url"),
    planTier: text("plan_tier").notNull().default("free"),
    trialCredits: integer("trial_credits").notNull().default(10),
    age18ConfirmedAt: timestamp("age_18_confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("users_username_idx").on(table.username)],
);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  githubInstallationId: bigint("github_installation_id", { mode: "number" }).notNull().unique(),
  orgLogin: text("org_login").notNull(),
  planTier: text("plan_tier").notNull().default("free"),
  seatLimit: integer("seat_limit").notNull().default(5),
  requireCheckRun: boolean("require_check_run").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orgMembers = pgTable(
  "org_members",
  {
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "member"] })
      .notNull()
      .default("member"),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index("org_members_user_id_idx").on(table.userId),
    check("org_members_role_check", sql`${table.role} IN ('owner', 'member')`),
  ],
);

export const defenseSessions = pgTable(
  "defense_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    repoFullName: text("repo_full_name").notNull(),
    prNumber: integer("pr_number").notNull(),
    commitSha: text("commit_sha").notNull(),
    mode: text("mode", { enum: ["voice", "text"] }).notNull(),
    complexityScore: integer("complexity_score").notNull().default(0),
    rubricJson: jsonb("rubric_json").$type<Record<string, unknown>>(),
    overallScore: integer("overall_score"),
    passed: boolean("passed").notNull().default(false),
    isPublicBadge: boolean("is_public_badge").notNull().default(false),
    durationSec: integer("duration_sec"),
    ed25519Jws: text("ed25519_jws"),
    publicSlug: text("public_slug").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("defense_sessions_user_id_idx").on(table.userId),
    index("defense_sessions_commit_sha_idx").on(table.commitSha),
    index("defense_sessions_public_slug_idx").on(table.publicSlug),
    index("defense_sessions_org_id_idx").on(table.orgId),
    check("defense_sessions_mode_check", sql`${table.mode} IN ('voice', 'text')`),
  ],
);

export const fsrsConceptCards = pgTable(
  "fsrs_concept_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conceptTag: text("concept_tag").notNull(),
    stability: doublePrecision("stability").notNull().default(0),
    difficulty: doublePrecision("difficulty").notNull().default(0),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
  },
  (table) => [
    index("fsrs_concept_cards_user_id_idx").on(table.userId),
    index("fsrs_concept_cards_user_due_idx").on(table.userId, table.dueAt),
    uniqueIndex("fsrs_concept_cards_user_tag_uniq").on(table.userId, table.conceptTag),
  ],
);

export const securityAuditLogs = pgTable(
  "security_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    eventType: text("event_type").notNull(),
    ipHash: text("ip_hash"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("security_audit_logs_actor_id_idx").on(table.actorId),
    index("security_audit_logs_created_at_idx").on(table.createdAt),
  ],
);

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    deliveryId: text("delivery_id").primaryKey(),
    eventName: text("event_name").notNull(),
    action: text("action"),
    repoFullName: text("repo_full_name"),
    prNumber: integer("pr_number"),
    commitSha: text("commit_sha"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("webhook_deliveries_received_at_idx").on(table.receivedAt)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Organization = typeof organizations.$inferSelect;
export type OrgMember = typeof orgMembers.$inferSelect;
export type DefenseSession = typeof defenseSessions.$inferSelect;
export type NewDefenseSession = typeof defenseSessions.$inferInsert;
export type FsrsConceptCard = typeof fsrsConceptCards.$inferSelect;
export type SecurityAuditLog = typeof securityAuditLogs.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
