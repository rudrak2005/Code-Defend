import { and, createDbClient, defenseSessions, eq, users } from "@codedefend/db";
import { signProofCard, verifyProofCard, type Ed25519Jwk } from "@codedefend/rubric";
import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Signs a passing defense session owned by the authenticated caller.
 * All signed fields (`repo`, `pr`, `commit_sha`, `user`, `score`) come strictly from Postgres —
 * client-supplied scores or repository names are NEVER trusted.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Sign in with GitHub before minting a signed badge." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const sessionId =
    body &&
    typeof body === "object" &&
    typeof (body as { sessionId?: unknown }).sessionId === "string"
      ? (body as { sessionId: string }).sessionId.trim()
      : "";
  if (!UUID_REGEX.test(sessionId)) {
    return NextResponse.json({ error: "A valid defense sessionId is required." }, { status: 400 });
  }

  const rawPrivateJwk = process.env.ED25519_PRIVATE_KEY_JWK?.trim();
  if (!rawPrivateJwk) {
    return NextResponse.json(
      { error: "Badge signing key is not configured on the server." },
      { status: 503 },
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const rows = await db
      .select({
        id: defenseSessions.id,
        userId: defenseSessions.userId,
        repoFullName: defenseSessions.repoFullName,
        prNumber: defenseSessions.prNumber,
        commitSha: defenseSessions.commitSha,
        overallScore: defenseSessions.overallScore,
        passed: defenseSessions.passed,
        publicSlug: defenseSessions.publicSlug,
      })
      .from(defenseSessions)
      .where(and(eq(defenseSessions.id, sessionId), eq(defenseSessions.userId, user.id)))
      .limit(1);

    const session = rows[0];
    if (!session) {
      return NextResponse.json(
        { error: "Defense session not found for your account." },
        { status: 404 },
      );
    }

    if (!session.passed || session.overallScore === null || session.overallScore < 75) {
      return NextResponse.json(
        { error: "Only passing defenses (score 75 or higher) can receive a signed badge." },
        { status: 400 },
      );
    }

    const userRows = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    const username = userRows[0]?.username ?? "verified-author";

    const privateJwk = JSON.parse(rawPrivateJwk) as Ed25519Jwk;
    const payload = {
      repo: session.repoFullName,
      pr: session.prNumber,
      commit_sha: session.commitSha,
      user: username,
      score: session.overallScore,
      timestamp: new Date().toISOString(),
    };

    const jws = await signProofCard(payload, privateJwk);
    const verification = await verifyProofCard(jws, {
      kty: privateJwk.kty,
      crv: privateJwk.crv,
      x: privateJwk.x,
      kid: privateJwk.kid,
    });

    const slug =
      session.publicSlug ??
      `${session.repoFullName.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}-pr-${session.prNumber}-${randomBytes(4).toString("hex")}`;

    await db
      .update(defenseSessions)
      .set({
        ed25519Jws: jws,
        publicSlug: slug,
        isPublicBadge: true,
      })
      .where(and(eq(defenseSessions.id, session.id), eq(defenseSessions.userId, user.id)));

    return NextResponse.json(
      {
        jws,
        slug,
        verifyUrl: `/verify/${slug}`,
        proofUrl: `/proof/${slug}`,
        verified: verification.valid,
        kid: verification.header?.kid,
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to sign badge";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await close();
  }
}
