import { NextResponse } from "next/server";
import { createDbClient, sql } from "@codedefend/db";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json(
      {
        status: "unconfigured",
        service: "codedefend-db",
        message: "DATABASE_URL is not configured",
      },
      { status: 503 },
    );
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    await db.execute(sql`SELECT 1`);
    return NextResponse.json(
      {
        status: "ok",
        service: "codedefend-db",
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database connection failed";
    return NextResponse.json(
      {
        status: "error",
        service: "codedefend-db",
        message,
      },
      { status: 500 },
    );
  } finally {
    await close();
  }
}
