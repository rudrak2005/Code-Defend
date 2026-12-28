import { and, createDbClient, defenseSessions, eq, organizations, users } from "@codedefend/db";
import { signProofCard, type Ed25519Jwk } from "@codedefend/rubric";
import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { syncEdgeBadge } from "@/lib/github/badge-sync";
import { updateDefenseCheckRunSuccess, upsertPrDefenseComment } from "@/lib/github/checks";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface ValidatedCompleteInput {
  mode: "voice" | "text";
  intentScore: number;
  edgeCaseScore: number;
  curveballScore: number;
  securityScore: number;
  weakConcepts: string[];
}

function isValidScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function parseCompleteBody(body: unknown): ValidatedCompleteInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  if (raw.mode !== "voice" && raw.mode !== "text") return null;
  if (
    !isValidScore(raw.intentScore) ||
    !isValidScore(raw.edgeCaseScore) ||
    !isValidScore(raw.curveballScore) ||
    !isValidScore(raw.securityScore)
  ) {
    return null;
  }
  const weakConcepts = Array.isArray(raw.weakConcepts)
    ? raw.weakConcepts
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .slice(0, 8)
    : [];
  return {
    mode: raw.mode,
    intentScore: raw.intentScore,
    edgeCaseScore: raw.edgeCaseScore,
    curveballScore: raw.curveballScore,
    securityScore: raw.securityScore,
    weakConcepts,
  };
}

/**
 * Completes a real defense session owned by the authenticated caller:
 * - Deterministically recomputes overall score & pass verdict server-side.
 * - Saves only metadata/scores (zero raw code, zero raw audio/transcripts).
 * - Signs badge, syncs edge badge, updates GitHub Check Run & sticky PR comment when passed.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  const { sessionId } = await context.params;
  if (!sessionId || sessionId === "pending") {
    return NextResponse.json({ error: "A valid sessionId is required." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in with GitHub to save results." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const data = parseCompleteBody(body);
  if (!data) {
    return NextResponse.json({ error: "Invalid completion payload." }, { status: 400 });
  }

  const overallScore = Math.round(
    data.intentScore * 0.25 +
      data.edgeCaseScore * 0.25 +
      data.curveballScore * 0.3 +
      data.securityScore * 0.2,
  );
  const passed = overallScore >= 75 && data.curveballScore >= 60;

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
        orgId: defenseSessions.orgId,
        repoFullName: defenseSessions.repoFullName,
        prNumber: defenseSessions.prNumber,
        commitSha: defenseSessions.commitSha,
        publicSlug: defenseSessions.publicSlug,
      })
      .from(defenseSessions)
      .where(and(eq(defenseSessions.id, sessionId), eq(defenseSessions.userId, user.id)))
      .limit(1);

    const session = rows[0];
    if (!session) {
      return NextResponse.json({ error: "Defense session not found." }, { status: 404 });
    }

    const rubricJson = {
      intent_score: Math.round(data.intentScore),
      edge_case_score: Math.round(data.edgeCaseScore),
      curveball_score: Math.round(data.curveballScore),
      security_score: Math.round(data.securityScore),
      overall_score: overallScore,
      passed,
      weak_concepts: data.weakConcepts,
    };

    let signedJws: string | null = null;
    let publicSlug: string | null = session.publicSlug;

    const rawPrivateJwk = process.env.ED25519_PRIVATE_KEY_JWK?.trim();
    if (passed && rawPrivateJwk) {
      const userRows = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      const username = userRows[0]?.username ?? "verified-author";

      try {
        const privateJwk = JSON.parse(rawPrivateJwk) as Ed25519Jwk;
        signedJws = await signProofCard(
          {
            repo: session.repoFullName,
            pr: session.prNumber,
            commit_sha: session.commitSha,
            user: username,
            score: overallScore,
            timestamp: new Date().toISOString(),
          },
          privateJwk,
        );
        publicSlug =
          publicSlug ??
          `${session.repoFullName.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}-pr-${session.prNumber}-${randomBytes(4).toString("hex")}`;
      } catch (error) {
        console.error("Badge signing failed during completion", {
          sessionId: session.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    await db
      .update(defenseSessions)
      .set({
        mode: data.mode,
        overallScore,
        passed,
        rubricJson,
        ed25519Jws: signedJws,
        publicSlug,
        isPublicBadge: Boolean(passed && publicSlug),
      })
      .where(and(eq(defenseSessions.id, session.id), eq(defenseSessions.userId, user.id)));

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin).replace(
      /\/+$/,
      "",
    );
    const badgeBaseUrl = (process.env.NEXT_PUBLIC_EDGE_WORKER_URL ?? appUrl).replace(/\/+$/, "");
    const verifyUrl = publicSlug ? `${appUrl}/verify/${publicSlug}` : `${appUrl}/dashboard`;

    await syncEdgeBadge({
      repoFullName: session.repoFullName,
      prNumber: session.prNumber,
      status: passed ? "verified" : "failed",
      score: overallScore,
      commitSha: session.commitSha,
    });

    if (
      passed &&
      session.orgId &&
      process.env.GITHUB_APP_ID &&
      process.env.GITHUB_APP_PRIVATE_KEY
    ) {
      const orgRows = await db
        .select({ githubInstallationId: organizations.githubInstallationId })
        .from(organizations)
        .where(eq(organizations.id, session.orgId))
        .limit(1);
      const installationId = orgRows[0]?.githubInstallationId;
      if (typeof installationId === "number") {
        await updateDefenseCheckRunSuccess({
          installationId,
          repoFullName: session.repoFullName,
          prNumber: session.prNumber,
          headSha: session.commitSha,
          score: overallScore,
          verifyUrl,
          badgeBaseUrl,
        }).catch(() => undefined);

        await upsertPrDefenseComment({
          installationId,
          repoFullName: session.repoFullName,
          prNumber: session.prNumber,
          headSha: session.commitSha,
          sessionId: session.id,
          appUrl,
          badgeBaseUrl,
          status: "verified",
          score: overallScore,
          verifyUrl,
        }).catch(() => undefined);
      }
    }

    return NextResponse.json(
      {
        overallScore,
        passed,
        publicSlug,
        proofUrl: publicSlug ? `/proof/${publicSlug}` : null,
        verifyUrl: publicSlug ? `/verify/${publicSlug}` : null,
      },
      { status: 200 },
    );
  } finally {
    await close();
  }
}
