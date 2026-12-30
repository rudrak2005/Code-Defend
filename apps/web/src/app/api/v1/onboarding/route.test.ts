import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockUpdateReturning = vi.fn();
const mockInsertValues = vi.fn();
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
  users: { id: "users.id" },
  securityAuditLogs: { actorId: "security_audit_logs.actor_id" },
  createDbClient: vi.fn(() => ({
    db: {
      update: () => ({
        set: () => ({
          where: () => ({
            returning: mockUpdateReturning,
          }),
        }),
      }),
      insert: () => ({
        values: mockInsertValues,
      }),
    },
    close: mockClose,
  })),
}));

import { POST } from "./route";

describe("POST /api/v1/onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = "postgresql://postgres:test@127.0.0.1:6543/postgres";
  });

  it("returns 401 Unauthorized when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const req = new NextRequest("http://localhost:3000/api/v1/onboarding", {
      method: "POST",
      body: JSON.stringify({ age18Confirmed: true, dpdpConsentAccepted: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when 18+ or DPDP consent checkbox is unchecked", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const req = new NextRequest("http://localhost:3000/api/v1/onboarding", {
      method: "POST",
      body: JSON.stringify({ age18Confirmed: true, dpdpConsentAccepted: false }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("confirms 18+ consent, sets trial_credits=10, and writes audit log", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockUpdateReturning.mockResolvedValue([
      { id: "user-1", trialCredits: 10, age18ConfirmedAt: new Date("2026-12-21T16:00:00Z") },
    ]);
    mockInsertValues.mockResolvedValue(undefined);

    const req = new NextRequest("http://localhost:3000/api/v1/onboarding", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.42" },
      body: JSON.stringify({ age18Confirmed: true, dpdpConsentAccepted: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { status: string; user: { trialCredits: number } };
    expect(body.status).toBe("ok");
    expect(body.user.trialCredits).toBe(10);
    expect(mockInsertValues).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });
});
