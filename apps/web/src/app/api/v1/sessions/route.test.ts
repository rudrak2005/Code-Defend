import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockProfileLimit = vi.fn();
const mockSessionsLimit = vi.fn();
const mockClose = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock("@codedefend/db", () => ({
  eq: vi.fn(() => "eq-expr"),
  desc: vi.fn(() => "desc-expr"),
  users: { id: "users.id", age18ConfirmedAt: "users.age_18_confirmed_at" },
  defenseSessions: {
    id: "defense_sessions.id",
    repoFullName: "defense_sessions.repo_full_name",
    prNumber: "defense_sessions.pr_number",
    commitSha: "defense_sessions.commit_sha",
    mode: "defense_sessions.mode",
    overallScore: "defense_sessions.overall_score",
    passed: "defense_sessions.passed",
    publicSlug: "defense_sessions.public_slug",
    createdAt: "defense_sessions.created_at",
    userId: "defense_sessions.user_id",
  },
  createDbClient: vi.fn(() => ({
    db: {
      select: (fields: Record<string, unknown>) => ({
        from: () => ({
          where: () => {
            if ("age18ConfirmedAt" in fields) {
              return { limit: mockProfileLimit };
            }
            return {
              orderBy: () => ({
                limit: mockSessionsLimit,
              }),
            };
          },
        }),
      }),
    },
    close: mockClose,
  })),
}));

import { GET } from "./route";

describe("GET /api/v1/sessions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = "postgresql://postgres:test@127.0.0.1:6543/postgres";
  });

  it("returns 401 Unauthorized when no valid session cookie is present", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns 403 Forbidden when user has not confirmed 18+ DPDP consent", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockProfileLimit.mockResolvedValue([{ age18ConfirmedAt: null }]);

    const res = await GET();
    expect(res.status).toBe(403);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it("returns 200 OK with user sessions when authenticated and consented", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockProfileLimit.mockResolvedValue([{ age18ConfirmedAt: new Date("2026-12-21T16:00:00Z") }]);
    mockSessionsLimit.mockResolvedValue([]);

    const res = await GET();
    expect(res.status).toBe(200);

    const body = (await res.json()) as { sessions: unknown[] };
    expect(body.sessions).toEqual([]);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });
});
