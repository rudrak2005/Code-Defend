import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: getUserMock,
    },
  }),
}));

import { GET, POST } from "./route";

describe("/api/v1/fsrs/cards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated GET requests", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns 401 for unauthenticated POST requests", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const req = new NextRequest("http://localhost:3000/api/v1/fsrs/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weakConcepts: ["null-check"], overallScore: 55 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when weakConcepts is empty or overallScore is out of range", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const req1 = new NextRequest("http://localhost:3000/api/v1/fsrs/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weakConcepts: [], overallScore: 55 }),
    });
    expect((await POST(req1)).status).toBe(400);

    const req2 = new NextRequest("http://localhost:3000/api/v1/fsrs/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weakConcepts: ["null-check"], overallScore: 150 }),
    });
    expect((await POST(req2)).status).toBe(400);
  });
});
