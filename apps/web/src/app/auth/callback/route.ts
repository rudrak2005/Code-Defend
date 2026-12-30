import { eq, users, securityAuditLogs, createDbClient } from "@codedefend/db";
import { NextResponse, type NextRequest } from "next/server";
import { hashClientIp } from "@/lib/auth/ip-hash";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const oauthErrorDescription = searchParams.get("error_description");

  if (oauthError) {
    const params = new URLSearchParams({
      error: oauthError,
      ...(oauthErrorDescription ? { detail: oauthErrorDescription.slice(0, 200) } : {}),
    });
    return NextResponse.redirect(`${origin}/login?${params.toString()}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_oauth_code`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    const params = new URLSearchParams({
      error: "oauth_exchange_failed",
      ...(error?.message ? { detail: error.message.slice(0, 200) } : {}),
    });
    return NextResponse.redirect(`${origin}/login?${params.toString()}`);
  }

  const authUser = data.user;
  const metadata = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const githubId = String(metadata.provider_id ?? metadata.sub ?? authUser.id);
  const username = String(
    metadata.user_name ?? metadata.preferred_username ?? metadata.name ?? "developer",
  );
  const avatarUrl = typeof metadata.avatar_url === "string" ? metadata.avatar_url : null;

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.redirect(`${origin}/login?error=database_unconfigured`);
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const existing = await db
      .select({ id: users.id, age18ConfirmedAt: users.age18ConfirmedAt })
      .from(users)
      .where(eq(users.id, authUser.id))
      .limit(1);

    let hasConfirmed18Plus = false;

    if (existing.length === 0) {
      await db.insert(users).values({
        id: authUser.id,
        githubId,
        username,
        avatarUrl,
        planTier: "free",
        trialCredits: 10,
      });
    } else {
      hasConfirmed18Plus = existing[0]?.age18ConfirmedAt != null;
      await db.update(users).set({ username, avatarUrl }).where(eq(users.id, authUser.id));
    }

    const ipHeader =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip");

    await db.insert(securityAuditLogs).values({
      actorId: authUser.id,
      eventType: "auth.github_login",
      ipHash: hashClientIp(ipHeader),
      metadata: {
        username,
        is_new_user: existing.length === 0,
      },
    });

    const destination = hasConfirmed18Plus ? "/dashboard" : "/onboarding";
    return NextResponse.redirect(`${origin}${destination}`);
  } finally {
    await close();
  }
}
