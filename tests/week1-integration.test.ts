import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { resolveAuthRedirect } from "@/lib/auth/gate";
import { hashClientIp } from "@/lib/auth/ip-hash";
import { buildCheckRunPayload, CHECK_RUN_NAME } from "@/lib/github/checks";
import { filterUnifiedDiff } from "@/lib/github/diff";
import { parsePullRequestWebhook, verifyGitHubSignature } from "@/lib/github/webhook";

describe("Week 1 Integration Gate (Auth -> Webhook -> Check Run -> Diff Filter)", () => {
  it("flows cleanly from unauthenticated gate through PR webhook, neutral check run, and filtered diff", async () => {
    // 1. Auth + DPDP 18+ consent gate
    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: false,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/login");
    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: true,
        hasConfirmed18Plus: false,
      }),
    ).toBe("/onboarding");
    expect(
      resolveAuthRedirect({
        pathname: "/dashboard",
        isAuthenticated: true,
        hasConfirmed18Plus: true,
      }),
    ).toBeNull();

    // 2. IP hashing (never stores raw IP)
    const ipHash = hashClientIp("203.0.113.10, 10.0.0.1");
    expect(ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(ipHash).not.toContain("203.0.113.10");

    // 3. GitHub Webhook HMAC-SHA256 verification + metadata-only parsing
    const secret = "week1-integration-secret-xyz";
    const rawBody = JSON.stringify({
      action: "opened",
      repository: { full_name: "rudrak2005/skill-drill-code" },
      pull_request: {
        number: 12,
        head: { sha: "0123456789abcdef" },
        user: { id: 123456 },
        body: "Sensitive PR description text that must not be persisted",
      },
      installation: { id: 888999 },
    });
    const validSig = `sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;

    expect(await verifyGitHubSignature(secret, rawBody, validSig)).toBe(true);
    expect(await verifyGitHubSignature(secret, `${rawBody} `, validSig)).toBe(false);

    const parsed = parsePullRequestWebhook(JSON.parse(rawBody));
    expect(parsed).toEqual({
      action: "opened",
      repoFullName: "rudrak2005/skill-drill-code",
      prNumber: 12,
      commitSha: "0123456789abcdef",
      authorGithubId: "123456",
      installationId: 888999,
    });
    if (!parsed) {
      throw new Error("Expected parsed webhook payload");
    }

    // 4. Non-blocking GitHub Check Run payload pointing to defense session page
    const checkRun = buildCheckRunPayload({
      repoFullName: parsed.repoFullName,
      prNumber: parsed.prNumber,
      headSha: parsed.commitSha,
      sessionId: "week1-sess-12",
      appUrl: "http://localhost:3000",
      requireCheckRun: false,
    });
    expect(checkRun.name).toBe(CHECK_RUN_NAME);
    expect(checkRun.status).toBe("completed");
    expect(checkRun.conclusion).toBe("neutral");
    expect(checkRun.details_url).toBe("http://localhost:3000/defend/week1-sess-12");

    // 5. Diff filter strips lockfiles, minified assets, and binaries before AST slicing
    const rawDiff = [
      "diff --git a/src/auth.ts b/src/auth.ts\n--- a/src/auth.ts\n+++ b/src/auth.ts\n@@ -1 +1 @@\n+export const verify = () => true;",
      "diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml\n--- a/pnpm-lock.yaml\n+++ b/pnpm-lock.yaml\n@@ -1 +1 @@\n+lockfileVersion: 9",
      "diff --git a/public/app.min.js b/public/app.min.js\n--- a/public/app.min.js\n+++ b/public/app.min.js\n@@ -1 +1 @@\n+!function(){}()",
      "diff --git a/public/logo.png b/public/logo.png\nGIT binary patch\nliteral 42",
    ].join("\n");

    const filtered = filterUnifiedDiff(rawDiff);
    expect(filtered.keptFiles).toEqual(["src/auth.ts"]);
    expect(filtered.skippedFiles.map((f) => f.filePath)).toEqual([
      "pnpm-lock.yaml",
      "public/app.min.js",
      "public/logo.png",
    ]);
  });
});
