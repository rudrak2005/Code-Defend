import {
  createDbClient,
  defenseSessions,
  eq,
  organizations,
  securityAuditLogs,
  users,
  webhookDeliveries,
} from "@codedefend/db";
import { NextResponse, type NextRequest } from "next/server";
import { syncEdgeBadge } from "@/lib/github/badge-sync";
import { createDefenseCheckRun, upsertPrDefenseComment } from "@/lib/github/checks";
import { parsePullRequestWebhook, verifyGitHubSignature } from "@/lib/github/webhook";

export const runtime = "nodejs";

function getAppUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured;
  return new URL(request.url).origin;
}

async function tryCreateCheckRun(params: {
  request: NextRequest;
  installationId: number | null;
  repoFullName: string;
  prNumber: number;
  headSha: string;
  sessionId: string | null;
  requireCheckRun: boolean;
}): Promise<{ checkRunId: number; conclusion: string | null } | null> {
  if (params.installationId === null) return null;
  if (!process.env.GITHUB_APP_ID || !process.env.GITHUB_APP_PRIVATE_KEY) return null;

  try {
    const created = await createDefenseCheckRun({
      installationId: params.installationId,
      repoFullName: params.repoFullName,
      prNumber: params.prNumber,
      headSha: params.headSha,
      sessionId: params.sessionId,
      appUrl: getAppUrl(params.request),
      requireCheckRun: params.requireCheckRun,
    });
    return { checkRunId: created.checkRunId, conclusion: created.conclusion };
  } catch (error) {
    console.error("Failed to create GitHub Check Run", {
      repo: params.repoFullName,
      prNumber: params.prNumber,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function tryUpsertPrComment(params: {
  request: NextRequest;
  installationId: number | null;
  repoFullName: string;
  prNumber: number;
  headSha: string;
  sessionId: string | null;
  status: "pending" | "outdated";
}): Promise<void> {
  if (params.installationId === null) return;
  if (!process.env.GITHUB_APP_ID || !process.env.GITHUB_APP_PRIVATE_KEY) return;
  try {
    await upsertPrDefenseComment({
      installationId: params.installationId,
      repoFullName: params.repoFullName,
      prNumber: params.prNumber,
      headSha: params.headSha,
      sessionId: params.sessionId,
      appUrl: getAppUrl(params.request),
      status: params.status,
    });
  } catch (error) {
    console.error("Failed to post/update PR comment", {
      repo: params.repoFullName,
      prNumber: params.prNumber,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json({ error: "Webhook secret is not configured" }, { status: 503 });
  }

  // Always read raw body text before JSON.parse so HMAC-SHA256 verification matches GitHub's bytes.
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const eventName = request.headers.get("x-github-event") ?? "";
  const deliveryId = request.headers.get("x-github-delivery") ?? "";

  const isValid = await verifyGitHubSignature(webhookSecret, rawBody, signature);
  if (!isValid) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  if (!deliveryId) {
    return NextResponse.json({ error: "Missing X-GitHub-Delivery header" }, { status: 400 });
  }

  if (eventName === "ping") {
    return NextResponse.json({ status: "pong", deliveryId }, { status: 200 });
  }

  if (eventName !== "pull_request") {
    return NextResponse.json({ status: "ignored", event: eventName, deliveryId }, { status: 200 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = parsePullRequestWebhook(payload);
  if (!parsed) {
    return NextResponse.json({ status: "ignored", event: eventName, deliveryId }, { status: 200 });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  }

  const { db, close } = createDbClient(databaseUrl);
  try {
    const insertedDelivery = await db
      .insert(webhookDeliveries)
      .values({
        deliveryId,
        eventName,
        action: parsed.action,
        repoFullName: parsed.repoFullName,
        prNumber: parsed.prNumber,
        commitSha: parsed.commitSha,
      })
      .onConflictDoNothing({ target: webhookDeliveries.deliveryId })
      .returning({ deliveryId: webhookDeliveries.deliveryId });

    if (insertedDelivery.length === 0) {
      return NextResponse.json({ status: "duplicate", deliveryId }, { status: 200 });
    }

    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.githubId, parsed.authorGithubId))
      .limit(1);

    const matchedUser = userRows[0];

    let orgId: string | null = null;
    let requireCheckRun = false;
    if (parsed.installationId !== null) {
      const orgRows = await db
        .select({ id: organizations.id, requireCheckRun: organizations.requireCheckRun })
        .from(organizations)
        .where(eq(organizations.githubInstallationId, parsed.installationId))
        .limit(1);
      orgId = orgRows[0]?.id ?? null;
      requireCheckRun = Boolean(orgRows[0]?.requireCheckRun);
    }

    const badgeStatus = parsed.action === "synchronize" ? "outdated" : "pending";

    if (!matchedUser) {
      await db.insert(securityAuditLogs).values({
        actorId: null,
        eventType: "webhook.pr_pending_unregistered",
        metadata: {
          delivery_id: deliveryId,
          action: parsed.action,
          repo_full_name: parsed.repoFullName,
          pr_number: parsed.prNumber,
          commit_sha: parsed.commitSha,
          author_github_id: parsed.authorGithubId,
        },
      });

      const checkRun = await tryCreateCheckRun({
        request,
        installationId: parsed.installationId,
        repoFullName: parsed.repoFullName,
        prNumber: parsed.prNumber,
        headSha: parsed.commitSha,
        sessionId: null,
        requireCheckRun,
      });

      await syncEdgeBadge({
        repoFullName: parsed.repoFullName,
        prNumber: parsed.prNumber,
        status: badgeStatus,
        commitSha: parsed.commitSha,
      });

      await tryUpsertPrComment({
        request,
        installationId: parsed.installationId,
        repoFullName: parsed.repoFullName,
        prNumber: parsed.prNumber,
        headSha: parsed.commitSha,
        sessionId: null,
        status: badgeStatus,
      });

      return NextResponse.json(
        {
          status: "accepted",
          deliveryId,
          sessionId: null,
          reason: "user_not_registered",
          duplicate: false,
          checkRun,
        },
        { status: 200 },
      );
    }

    const sessionRows = await db
      .insert(defenseSessions)
      .values({
        userId: matchedUser.id,
        orgId,
        repoFullName: parsed.repoFullName,
        prNumber: parsed.prNumber,
        commitSha: parsed.commitSha,
        mode: "text",
        complexityScore: 0,
        passed: false,
        isPublicBadge: false,
      })
      .returning({ id: defenseSessions.id });

    const sessionId = sessionRows[0]?.id ?? null;
    const checkRun = await tryCreateCheckRun({
      request,
      installationId: parsed.installationId,
      repoFullName: parsed.repoFullName,
      prNumber: parsed.prNumber,
      headSha: parsed.commitSha,
      sessionId,
      requireCheckRun,
    });

    await syncEdgeBadge({
      repoFullName: parsed.repoFullName,
      prNumber: parsed.prNumber,
      status: badgeStatus,
      commitSha: parsed.commitSha,
    });

    await tryUpsertPrComment({
      request,
      installationId: parsed.installationId,
      repoFullName: parsed.repoFullName,
      prNumber: parsed.prNumber,
      headSha: parsed.commitSha,
      sessionId,
      status: badgeStatus,
    });

    return NextResponse.json(
      {
        status: "accepted",
        deliveryId,
        sessionId,
        duplicate: false,
        checkRun,
      },
      { status: 200 },
    );
  } finally {
    await close();
  }
}
