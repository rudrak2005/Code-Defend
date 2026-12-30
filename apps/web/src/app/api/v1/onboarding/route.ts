import { createDbClient, eq, securityAuditLogs, users } from "@codedefend/db";
import { NextResponse, type NextRequest } from "next/server";
import { hashClientIp } from "@/lib/auth/ip-hash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface OnboardingPayload {
  age18Confirmed?: unknown;
  dpdpConsentAccepted?: unknown;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: OnboardingPayload;
  try {
    body = (await request.json()) as OnboardingPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (body.age18Confirmed !== true || body.dpdpConsentAccepted !== true) {
    return NextResponse.json(
      { error: "Both 18+ age affirmation and DPDP privacy consent are required" },
      { status: 400 },
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const confirmedAt = new Date();
    const updated = await db
      .update(users)
      .set({
        age18ConfirmedAt: confirmedAt,
        trialCredits: 10,
      })
      .where(eq(users.id, user.id))
      .returning({
        id: users.id,
        trialCredits: users.trialCredits,
        age18ConfirmedAt: users.age18ConfirmedAt,
      });

    if (updated.length === 0) {
      return NextResponse.json({ error: "User profile not found" }, { status: 404 });
    }

    const ipHeader =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip");

    await db.insert(securityAuditLogs).values({
      actorId: user.id,
      eventType: "dpdp.consent_confirmed",
      ipHash: hashClientIp(ipHeader),
      metadata: {
        age_18_confirmed: true,
        dpdp_consent_accepted: true,
      },
    });

    return NextResponse.json(
      {
        status: "ok",
        user: updated[0],
      },
      { status: 200 },
    );
  } finally {
    await close();
  }
}
