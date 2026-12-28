import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const seenDeliveries = new Set<string>();
const createdSessions: Array<Record<string, unknown>> = [];
const createdAudits: Array<Record<string, unknown>> = [];
const mockUsersByGithubId = new Map<string, { id: string }>();
const mockClose = vi.fn();
const mockCreateDefenseCheckRun = vi.fn();
const mockUpsertPrDefenseComment = vi.fn().mockResolvedValue({ commentId: 1, updated: false });

vi.mock("@/lib/github/checks", () => ({
  createDefenseCheckRun: (...args: unknown[]) => mockCreateDefenseCheckRun(...args),
  upsertPrDefenseComment: (...args: unknown[]) => mockUpsertPrDefenseComment(...args),
}));

vi.mock("@codedefend/db", () => ({
  eq: vi.fn((col: string, val: unknown) => ({ col, val })),
  webhookDeliveries: { deliveryId: "webhook_deliveries.delivery_id" },
  users: { id: "users.id", githubId: "users.github_id" },
  organizations: { id: "organizations.id", githubInstallationId: "organizations.installation_id" },
  defenseSessions: { id: "defense_sessions.id" },
  securityAuditLogs: { id: "security_audit_logs.id" },
  createDbClient: vi.fn(() => ({
    db: {
      insert: (table: { deliveryId?: string; id?: string }) => ({
        values: (row: Record<string, unknown>) => {
          if (table.deliveryId) {
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  const id = String(row.deliveryId);
                  if (seenDeliveries.has(id)) return [];
                  seenDeliveries.add(id);
                  return [{ deliveryId: id }];
                },
              }),
            };
          }
          if (table.id === "defense_sessions.id") {
            return {
              returning: async () => {
                const session = { id: `session-${createdSessions.length + 1}`, ...row };
                createdSessions.push(session);
                return [{ id: session.id }];
              },
            };
          }
          createdAudits.push(row);
          return Promise.resolve();
        },
      }),
      select: () => ({
        from: (table: { githubId?: string; githubInstallationId?: string }) => ({
          where: (cond: { val: unknown }) => ({
            limit: async () => {
              if (table.githubId) {
                const matched = mockUsersByGithubId.get(String(cond.val));
                return matched ? [matched] : [];
              }
              return [];
            },
          }),
        }),
      }),
    },
    close: mockClose,
  })),
}));

import { POST } from "./route";

const TEST_SECRET = "test-webhook-secret-1234567890";

function signBody(body: string, secret = TEST_SECRET): string {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

function makePrPayload(action: string, githubUserId = 4242, sha = "abc123def456"): string {
  return JSON.stringify({
    action,
    repository: { full_name: "rudrak2005/skill-drill-code" },
    pull_request: {
      number: 7,
      head: { sha },
      user: { id: githubUserId },
    },
    installation: { id: 999001 },
  });
}

describe("POST /api/webhooks/github", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seenDeliveries.clear();
    createdSessions.length = 0;
    createdAudits.length = 0;
    mockUsersByGithubId.clear();
    mockUsersByGithubId.set("4242", { id: "user-uuid-4242" });
    process.env.GITHUB_WEBHOOK_SECRET = TEST_SECRET;
    process.env.GITHUB_APP_ID = "123456";
    process.env.GITHUB_APP_PRIVATE_KEY = "fake-key";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.DATABASE_URL = "postgresql://postgres:test@127.0.0.1:6543/postgres";
    mockCreateDefenseCheckRun.mockResolvedValue({
      checkRunId: 777001,
      htmlUrl: "https://github.com/rudrak2005/skill-drill-code/runs/777001",
      status: "completed",
      conclusion: "neutral",
    });
  });

  it("returns 401 when signature header is missing", async () => {
    const body = makePrPayload("opened");
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-missing-sig",
      },
      body,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(createdSessions).toHaveLength(0);
  });

  it("returns 401 when payload is tampered after signing", async () => {
    const originalBody = makePrPayload("opened", 4242, "goodsha");
    const validSignature = signBody(originalBody);
    const tamperedBody = makePrPayload("opened", 4242, "tamperedsha");

    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": validSignature,
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-tampered",
      },
      body: tamperedBody,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(createdSessions).toHaveLength(0);
  });

  it("accepts valid HMAC pull_request.opened and creates pending defense session under 500ms", async () => {
    const body = makePrPayload("opened");
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": signBody(body),
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-opened-1",
      },
      body,
    });

    const start = performance.now();
    const res = await POST(req);
    const elapsedMs = performance.now() - start;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeLessThan(500);

    const json = (await res.json()) as { status: string; sessionId: string; duplicate: boolean };
    expect(json.status).toBe("accepted");
    expect(json.sessionId).toBe("session-1");
    expect(json.duplicate).toBe(false);
    expect(createdSessions).toHaveLength(1);
    expect(createdSessions[0]).toMatchObject({
      userId: "user-uuid-4242",
      repoFullName: "rudrak2005/skill-drill-code",
      prNumber: 7,
      commitSha: "abc123def456",
      passed: false,
    });
    expect(mockCreateDefenseCheckRun).toHaveBeenCalledWith(
      expect.objectContaining({
        installationId: 999001,
        repoFullName: "rudrak2005/skill-drill-code",
        prNumber: 7,
        headSha: "abc123def456",
        sessionId: "session-1",
        requireCheckRun: false,
      }),
    );
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it("still returns 200 OK if GitHub Check Run creation fails with 403", async () => {
    mockCreateDefenseCheckRun.mockRejectedValueOnce(
      new Error("403 Resource not accessible by integration"),
    );

    const body = makePrPayload("opened");
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": signBody(body),
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-403-check",
      },
      body,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; checkRun: null };
    expect(json.status).toBe("accepted");
    expect(json.checkRun).toBeNull();
  });

  it("is 100% idempotent for duplicate X-GitHub-Delivery IDs", async () => {
    const body = makePrPayload("opened");
    const makeReq = () =>
      new NextRequest("http://localhost:3000/api/webhooks/github", {
        method: "POST",
        headers: {
          "x-hub-signature-256": signBody(body),
          "x-github-event": "pull_request",
          "x-github-delivery": "deliv-dup-1",
        },
        body,
      });

    const first = await POST(makeReq());
    const second = await POST(makeReq());

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const secondJson = (await second.json()) as { status: string };
    expect(secondJson.status).toBe("duplicate");
    expect(createdSessions).toHaveLength(1);
  });

  it("handles pull_request.synchronize for unregistered user without storing raw code", async () => {
    const body = makePrPayload("synchronize", 99999);
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": signBody(body),
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-sync-unreg",
      },
      body,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; sessionId: null; reason: string };
    expect(json.status).toBe("accepted");
    expect(json.sessionId).toBeNull();
    expect(json.reason).toBe("user_not_registered");
    expect(createdSessions).toHaveLength(0);
    expect(createdAudits).toHaveLength(1);
    expect(createdAudits[0]?.eventType).toBe("webhook.pr_pending_unregistered");
  });

  it("responds pong to valid signed ping events", async () => {
    const body = JSON.stringify({ zen: "Keep it simple." });
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": signBody(body),
        "x-github-event": "ping",
        "x-github-delivery": "deliv-ping-1",
      },
      body,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("pong");
  });

  it("ignores non-handled pull_request actions cleanly", async () => {
    const body = makePrPayload("closed");
    const req = new NextRequest("http://localhost:3000/api/webhooks/github", {
      method: "POST",
      headers: {
        "x-hub-signature-256": signBody(body),
        "x-github-event": "pull_request",
        "x-github-delivery": "deliv-closed-1",
      },
      body,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("ignored");
    expect(createdSessions).toHaveLength(0);
  });
});
