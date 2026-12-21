import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

/**
 * Supabase Transaction Pooler (port 6543) does not support prepared statements.
 * Always keep `prepare: false` so Drizzle queries work across PgBouncer poolers.
 */
export const DEFAULT_POOLER_OPTIONS = {
  prepare: false,
  max: 10,
} as const;

export interface CreateDbClientResult {
  db: Database;
  close: () => Promise<void>;
}

export function createDbClient(databaseUrl: string): CreateDbClientResult {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to initialize the database client.");
  }

  const client = postgres(databaseUrl, {
    prepare: DEFAULT_POOLER_OPTIONS.prepare,
    max: DEFAULT_POOLER_OPTIONS.max,
  });

  const db = drizzle(client, { schema });

  return {
    db,
    close: async () => {
      await client.end({ timeout: 5 });
    },
  };
}
