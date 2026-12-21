import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockGetSession = vi.fn();
const mockFetchPullRequestDiff = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      getSession: mockGetSession,
    },
  })),
}));

vi.mock("@/lib/github/diff", () => ({
  fetchPullRequestDiff: (...args: unknown[]) => mockFetchPullRequestDiff(...args),
}));

import { GET } from "./route";

describe("GET /api/v1/pr/diff", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 Unauthorized when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const req = new NextRequest(
      "http://localhost:3000/api/v1/pr/diff?owner=rudrak2005&repo=skill-drill-code&pr=1",
    );
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 Bad Request for invalid query parameters", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const req = new NextRequest(
      "http://localhost:3000/api/v1/pr/diff?owner=bad/owner&repo=test&pr=0",
    );
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("streams filtered diff with user provider_token and ETag header", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockGetSession.mockResolvedValue({ data: { session: { provider_token: "gho_secret_user" } } });
    mockFetchPullRequestDiff.mockResolvedValue({
      filteredDiff: "diff --git a/src/a.ts b/src/a.ts\n+const a = 1;",
      keptFiles: ["src/a.ts"],
      skippedFiles: [{ filePath: "pnpm-lock.yaml", reason: "lockfile" }],
      totalBytesBefore: 1000,
      totalBytesAfter: 44,
      etag: 'W/"abc123"',
      cached: false,
      fallbackUsed: false,
    });

    const req = new NextRequest(
      "http://localhost:3000/api/v1/pr/diff?owner=rudrak2005&repo=private-repo&pr=5",
      {
        headers: { "if-none-match": 'W/"prev"' },
      },
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('W/"abc123"');
    expect(mockFetchPullRequestDiff).toHaveBeenCalledWith({
      owner: "rudrak2005",
      repo: "private-repo",
      prNumber: 5,
      githubToken: "gho_secret_user",
      clientEtag: 'W/"prev"',
    });

    const body = (await res.json()) as {
      stats: { keptCount: number; skippedCount: number };
    };
    expect(body.stats.keptCount).toBe(1);
    expect(body.stats.skippedCount).toBe(1);
  });
});
