import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();
const signOutMock = vi.fn(async () => ({}));
const insertValuesMock = vi.fn(async () => []);
const deleteWhereMock = vi.fn(async () => []);

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: getUserMock,
      signOut: signOutMock,
    },
  }),
}));

vi.mock("@codedefend/db", () => ({
  createDbClient: () => ({
    db: {
      insert: () => ({ values: insertValuesMock }),
      delete: () => ({ where: deleteWhereMock }),
    },
    close: async () => {},
  }),
  eq: (a: unknown, b: unknown) => ({ a, b }),
  securityAuditLogs: {},
  users: { id: "users.id" },
}));

import { DELETE } from "./route";

const ERASE_CONFIRMATION_TOKEN = "DELETE_MY_ACCOUNT";

describe("DELETE /api/v1/account (DPDP Rule 8 Erasure)", () => {
  const origDb = process.env.DATABASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = "postgres://fake/test";
  });

  afterEach(() => {
    process.env.DATABASE_URL = origDb;
  });

  it("returns 401 when unauthenticated", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const req = new NextRequest("http://localhost:3000/api/v1/account", {
      method: "DELETE",
      body: JSON.stringify({ confirm: ERASE_CONFIRMATION_TOKEN }),
    });
    expect((await DELETE(req)).status).toBe(401);
  });

  it("returns 400 when confirmation token is missing or wrong", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "user-del-1" } } });
    const req = new NextRequest("http://localhost:3000/api/v1/account", {
      method: "DELETE",
      body: JSON.stringify({ confirm: "nope" }),
    });
    expect((await DELETE(req)).status).toBe(400);
    expect(deleteWhereMock).not.toHaveBeenCalled();
  });

  it("writes anonymized audit log (actorId=null) and cascade-deletes user on confirmation", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "user-del-1" } } });
    const req = new NextRequest("http://localhost:3000/api/v1/account", {
      method: "DELETE",
      headers: { "x-forwarded-for": "203.0.113.55" },
      body: JSON.stringify({ confirm: ERASE_CONFIRMATION_TOKEN }),
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);

    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: null,
        eventType: "dpdp_account_erased",
      }),
    );
    expect(deleteWhereMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });
});
