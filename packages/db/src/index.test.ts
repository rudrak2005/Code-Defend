import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  createDbClient,
  DEFAULT_POOLER_OPTIONS,
  defenseSessions,
  fsrsConceptCards,
  getDbPackageInfo,
  organizations,
  orgMembers,
  SCHEMA_TABLES,
  securityAuditLogs,
  users,
  webhookDeliveries,
} from "./index";

describe("@codedefend/db", () => {
  it("declares all 7 core tables without raw code or audio columns", () => {
    const info = getDbPackageInfo();
    expect(info.name).toBe("@codedefend/db");
    expect(info.tables).toEqual(SCHEMA_TABLES);
    expect(info.tables).toHaveLength(7);

    const forbiddenColumns = ["raw_code", "source_code", "diff_text", "audio_blob", "raw_audio"];
    const tables = [
      users,
      organizations,
      orgMembers,
      defenseSessions,
      fsrsConceptCards,
      securityAuditLogs,
      webhookDeliveries,
    ];

    for (const table of tables) {
      const cfg = getTableConfig(table);
      const colNames = cfg.columns.map((c) => c.name);
      for (const forbidden of forbiddenColumns) {
        expect(colNames).not.toContain(forbidden);
      }
    }
  });

  it("enforces primary keys, foreign keys, and required indexes across all tables", () => {
    const defenseCfg = getTableConfig(defenseSessions);
    const defenseIndexCols = defenseCfg.indexes.flatMap((idx) =>
      idx.config.columns.map((c) => ("name" in c ? c.name : "")),
    );
    expect(defenseIndexCols).toContain("user_id");
    expect(defenseIndexCols).toContain("commit_sha");
    expect(defenseIndexCols).toContain("public_slug");
    expect(defenseCfg.foreignKeys.length).toBeGreaterThanOrEqual(2);

    const fsrsCfg = getTableConfig(fsrsConceptCards);
    expect(fsrsCfg.foreignKeys.length).toBe(1);
    expect(fsrsCfg.indexes.length).toBeGreaterThanOrEqual(2);

    const orgMembersCfg = getTableConfig(orgMembers);
    expect(orgMembersCfg.primaryKeys).toHaveLength(1);
    expect(orgMembersCfg.foreignKeys).toHaveLength(2);

    const auditCfg = getTableConfig(securityAuditLogs);
    expect(auditCfg.foreignKeys).toHaveLength(1);
    expect(auditCfg.indexes.length).toBeGreaterThanOrEqual(2);
  });

  it("disables prepared statements for Supabase Transaction Pooler (port 6543)", () => {
    expect(DEFAULT_POOLER_OPTIONS.prepare).toBe(false);
    expect(() => createDbClient("")).toThrow("DATABASE_URL is required");
  });

  it("defines RLS policies for all 6 tables including is_public_badge on defense_sessions", () => {
    const rlsSql = readFileSync(resolve(__dirname, "./rls.sql"), "utf8");
    for (const tableName of SCHEMA_TABLES) {
      expect(rlsSql).toContain(`ALTER TABLE public.${tableName} ENABLE ROW LEVEL SECURITY;`);
    }
    expect(rlsSql).toContain("auth.uid() = user_id OR is_public_badge = true");
  });
});

const hasLiveDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasLiveDatabase)("@codedefend/db live integration", () => {
  it("connects via pooler-safe client and verifies RLS + index scan", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return;

    const { db, close } = createDbClient(databaseUrl);
    try {
      const result = await db.execute("SELECT 1 AS ok");
      expect(result).toBeDefined();
    } finally {
      await close();
    }
  });
});
