import { createDbClient, eq, securityAuditLogs, users } from "@codedefend/db";
import { NextResponse, type NextRequest } from "next/server";
import { hashClientIp } from "@/lib/auth/ip-hash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const ERASE_CONFIRMATION_TOKEN = "DELETE_MY_ACCOUNT";

/**
 * DPDP Act 2023 Rule 8 Account & Data Erasure endpoint.
 * - Cascades deletion across `defense_sessions`, `fsrs_concept_cards`, and `org_members`.
 * - Retains ONLY an anonymized security audit log (`actorId: null`, SHA-256 IP hash) for 1 year.
 */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { confirm?: unknown } = {};
  try {
    body = (await request.json()) as { confirm?: unknown };
  } catch {
    return NextResponse.json(
      { error: `Send JSON body { "confirm": "${ERASE_CONFIRMATION_TOKEN}" }.` },
      { status: 400 },
    );
  }

  if (body.confirm !== ERASE_CONFIRMATION_TOKEN) {
    return NextResponse.json(
      { error: `Confirmation required: set confirm="${ERASE_CONFIRMATION_TOKEN}".` },
      { status: 400 },
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "DATABASE_URL is not configured" }, { status: 500 });
  }

  const forwarded = request.headers.get("x-forwarded-for");
  const ipHash = hashClientIp(forwarded);

  const { db, close } = createDbClient(databaseUrl);
  try {
    // 1. Insert anonymized DPDP Rule 6 audit entry (zero PII / actorId null).
    await db.insert(securityAuditLogs).values({
      actorId: null,
      eventType: "dpdp_account_erased",
      ipHash,
      metadata: {
        compliance: "DPDP_2023_Rule_8",
        retentionPolicy: "1_year_anonymized_audit_only",
        rawDataRetained: false,
      },
    });

    // 2. Delete user row -> Postgres ON DELETE CASCADE wipes sessions, FSRS cards & memberships.
    await db.delete(users).where(eq(users.id, user.id));
  } finally {
    await close();
  }

  await supabase.auth.signOut().catch(() => {});

  return NextResponse.json(
    {
      deleted: true,
      compliance: "DPDP_2023_Rule_8",
      auditLogAnonymized: true,
    },
    { status: 200 },
  );
}
