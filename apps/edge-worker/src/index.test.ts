import { describe, expect, it, vi } from "vitest";
import { app, pingSupabaseKeepAlive } from "./index";

describe("GET /health", () => {
  it("returns 200 OK with edge worker metadata", async () => {
    const response = await app.request("/health");
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      status: string;
      service: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("codedefend-edge-worker");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it("includes CORS headers allowing X-BYOK-Key", async () => {
    const response = await app.request("/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, X-BYOK-Key",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-headers")).toContain("X-BYOK-Key");
  });
});

describe("pingSupabaseKeepAlive", () => {
  it("skips cleanly when Supabase env vars are missing", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const result = await pingSupabaseKeepAlive({}, "0 0 */3 * *", fetchMock);
    expect(result).toEqual({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a single lightweight GET read query to /rest/v1/users?select=id&limit=1", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("[]", { status: 200 }));
    const result = await pingSupabaseKeepAlive(
      {
        SUPABASE_URL: "https://example.supabase.co/",
        SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
      },
      "0 0 */3 * *",
      fetchMock,
    );

    expect(result).toEqual({ ok: true, status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/rest/v1/users?select=id&limit=1",
      expect.objectContaining({
        method: "GET",
        headers: {
          Authorization: "Bearer test-service-role-key",
          apikey: "test-service-role-key",
        },
      }),
    );
  });

  it("handles non-OK status and network errors without throwing", async () => {
    const serverErr = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("error", { status: 503 }));
    expect(
      await pingSupabaseKeepAlive(
        {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "test-key",
        },
        "0 0 */3 * *",
        serverErr,
      ),
    ).toEqual({ ok: false, status: 503 });

    const netErr = vi.fn<typeof fetch>().mockRejectedValue(new Error("network down"));
    expect(
      await pingSupabaseKeepAlive(
        {
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "test-key",
        },
        "0 0 */3 * *",
        netErr,
      ),
    ).toEqual({ ok: false, error: "network down" });
  });
});
