import { generateEd25519KeyPair, verifyProofCard } from "@codedefend/rubric";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockSelectLimit = vi.fn();
const mockUpdateWhere = vi.fn().mockResolvedValue([]);

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: mockGetUser },
  }),
}));

vi.mock("@codedefend/db", () => ({
  and: (...args: unknown[]) => args,
  eq: (...args: unknown[]) => args,
  defenseSessions: {
    id: "id",
    userId: "user_id",
    repoFullName: "repo_full_name",
    prNumber: "pr_number",
    commitSha: "commit_sha",
    overallScore: "overall_score",
    passed: "passed",
    publicSlug: "public_slug",
  },
  users: { id: "id", username: "username" },
  createDbClient: () => ({
    db: {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: mockSelectLimit,
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: mockUpdateWhere,
        }),
      }),
    },
    close: async () => undefined,
  }),
}));

import { POST } from "./route";

const VALID_SESSION_ID = "11111111-1111-4111-8111-111111111111";

describe("POST /api/v1/proof/sign", () => {
  const originalPrivateKey = process.env.ED25519_PRIVATE_KEY_JWK;
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = "postgres://example.invalid/db";
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-123" } } });
  });

  afterEach(() => {
    process.env.ED25519_PRIVATE_KEY_JWK = originalPrivateKey;
    process.env.DATABASE_URL = originalDbUrl;
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const req = new NextRequest("http://localhost:3000/api/v1/proof/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: VALID_SESSION_ID }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("rejects missing or foreign defense sessions with 404", async () => {
    const { privateJwk } = await generateEd25519KeyPair();
    process.env.ED25519_PRIVATE_KEY_JWK = JSON.stringify(privateJwk);
    mockSelectLimit.mockResolvedValueOnce([]);

    const req = new NextRequest("http://localhost:3000/api/v1/proof/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: VALID_SESSION_ID }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it("rejects failing defenses (score < 75) with 400", async () => {
    const { privateJwk } = await generateEd25519KeyPair();
    process.env.ED25519_PRIVATE_KEY_JWK = JSON.stringify(privateJwk);
    mockSelectLimit.mockResolvedValueOnce([
      {
        id: VALID_SESSION_ID,
        userId: "user-123",
        repoFullName: "rudrak2005/Code-Defend",
        prNumber: 12,
        commitSha: "37ebac1",
        overallScore: 68,
        passed: false,
        publicSlug: null,
      },
    ]);

    const req = new NextRequest("http://localhost:3000/api/v1/proof/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: VALID_SESSION_ID, score: 100 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("signs strictly from Postgres session columns (ignores client-spoofed fields)", async () => {
    const { publicJwk, privateJwk } = await generateEd25519KeyPair();
    process.env.ED25519_PRIVATE_KEY_JWK = JSON.stringify(privateJwk);

    mockSelectLimit
      .mockResolvedValueOnce([
        {
          id: VALID_SESSION_ID,
          userId: "user-123",
          repoFullName: "rudrak2005/Code-Defend",
          prNumber: 42,
          commitSha: "37ebac1abcdef",
          overallScore: 91,
          passed: true,
          publicSlug: null,
        },
      ])
      .mockResolvedValueOnce([{ username: "rudrak2005" }]);

    const req = new NextRequest("http://localhost:3000/api/v1/proof/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: VALID_SESSION_ID,
        repo: "evil/spoofed",
        score: 100,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { jws: string; verified: boolean; verifyUrl: string };
    expect(body.verified).toBe(true);
    expect(body.verifyUrl).toMatch(/^\/verify\//);

    const checked = await verifyProofCard(body.jws, publicJwk);
    expect(checked.valid).toBe(true);
    expect(checked.payload?.repo).toBe("rudrak2005/Code-Defend");
    expect(checked.payload?.score).toBe(91);
    expect(checked.payload?.commit_sha).toBe("37ebac1abcdef");
    expect(mockUpdateWhere).toHaveBeenCalledTimes(1);
  });
});
