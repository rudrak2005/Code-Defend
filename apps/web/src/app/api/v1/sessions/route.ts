import { createDbClient, defenseSessions, desc, eq, users } from "@codedefend/db";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const profileRows = await db
      .select({ age18ConfirmedAt: users.age18ConfirmedAt })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!profileRows[0]?.age18ConfirmedAt) {
      return NextResponse.json({ error: "DPDP 18+ consent required" }, { status: 403 });
    }

    const sessions = await db
      .select({
        id: defenseSessions.id,
        repoFullName: defenseSessions.repoFullName,
        prNumber: defenseSessions.prNumber,
        commitSha: defenseSessions.commitSha,
        mode: defenseSessions.mode,
        overallScore: defenseSessions.overallScore,
        passed: defenseSessions.passed,
        publicSlug: defenseSessions.publicSlug,
        createdAt: defenseSessions.createdAt,
      })
      .from(defenseSessions)
      .where(eq(defenseSessions.userId, user.id))
      .orderBy(desc(defenseSessions.createdAt))
      .limit(25);

    return NextResponse.json({ sessions }, { status: 200 });
  } finally {
    await close();
  }
}
