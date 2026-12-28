export { and, asc, desc, eq, getTableColumns, gt, inArray, sql } from "drizzle-orm";
export {
  createDbClient,
  DEFAULT_POOLER_OPTIONS,
  type CreateDbClientResult,
  type Database,
} from "./client";
export {
  defenseSessions,
  fsrsConceptCards,
  organizations,
  orgMembers,
  securityAuditLogs,
  users,
  webhookDeliveries,
  type DefenseSession,
  type FsrsConceptCard,
  type NewDefenseSession,
  type NewUser,
  type Organization,
  type OrgMember,
  type SecurityAuditLog,
  type User,
  type WebhookDelivery,
} from "./schema";

export const SCHEMA_TABLES = [
  "users",
  "organizations",
  "org_members",
  "defense_sessions",
  "fsrs_concept_cards",
  "security_audit_logs",
  "webhook_deliveries",
] as const;

export type SchemaTableName = (typeof SCHEMA_TABLES)[number];

export function getDbPackageInfo(): { name: string; tables: readonly SchemaTableName[] } {
  return {
    name: "@codedefend/db",
    tables: SCHEMA_TABLES,
  };
}
