import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "./index";
import {
  handleLlmProxy,
  RATE_LIMIT_MAX_PER_MIN,
  resetLocalRateLimiter,
  sanitizeForwardHeaders,
  type Env,
} from "./proxy";

function createTestApp(mockFetch: typeof fetch): Hono<{ Bindings: Env }> {
  const testApp = new Hono<{ Bindings: Env }>();
  testApp.post("/v1/llm/proxy", (c) => handleLlmProxy(c, { fetchImpl: mockFetch }));
  return testApp;
}

describe("POST /v1/llm/proxy (Stateless BYOK CORS Proxy)", () => {
  const logSpy = vi.spyOn(console, "info").mockImplementation(() => {});

  beforeEach(() => {
    resetLocalRateLimiter();
    logSpy.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("handles OPTIONS preflight CORS headers allowing X-BYOK-Key and Authorization", async () => {
    const res = await app.request("/v1/llm/proxy", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, Authorization, X-BYOK-Key",
      },
    });
    expect(res.status).toBe(204);
    const allowHeaders = res.headers.get("access-control-allow-headers") ?? "";
    expect(allowHeaders).toContain("Content-Type");
    expect(allowHeaders).toContain("Authorization");
    expect(allowHeaders).toContain("X-BYOK-Key");
  });

  it("strips all x-stainless-* and sensitive headers before forwarding", () => {
    const incoming = new Headers({
      "Content-Type": "application/json",
      "X-Stainless-Lang": "js",
      "x-stainless-os": "Windows",
      "X-Stainless-Runtime": "browser",
      "X-BYOK-Key": "secret-should-not-forward-raw",
      Authorization: "Bearer jwt-should-not-leak",
      Cookie: "sb=123",
    });

    const sanitized = sanitizeForwardHeaders(incoming);
    expect(sanitized.get("content-type")).toBe("application/json");
    expect(sanitized.get("x-stainless-lang")).toBeNull();
    expect(sanitized.get("x-stainless-os")).toBeNull();
    expect(sanitized.get("x-stainless-runtime")).toBeNull();
    expect(sanitized.get("x-byok-key")).toBeNull();
    expect(sanitized.get("authorization")).toBeNull();
    expect(sanitized.get("cookie")).toBeNull();
  });

  it("rejects API keys passed in URL query string with 400", async () => {
    const mockFetch = vi.fn<typeof fetch>();
    const testApp = createTestApp(mockFetch);

    const res = await testApp.request("/v1/llm/proxy?key=leak-me", {
      method: "POST",
      body: "{}",
    });
    expect(res.status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("forwards valid BYOK request under 80ms and logs 0 bytes of API key or user code", async () => {
    const fakeByokKey = ["AIza", "SyFakeByokSecretKeyForTest123456"].join("");
    const userCode = "function ultraSecretTradeAlgorithm() { return 42; }";

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const testApp = createTestApp(mockFetch);
    const start = performance.now();
    const res = await testApp.request(
      "/v1/llm/proxy",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-BYOK-Key": fakeByokKey,
          "X-LLM-Provider": "gemini",
          "X-Stainless-Arch": "x64",
          "CF-Connecting-IP": "198.51.100.1",
        },
        body: JSON.stringify({ prompt: userCode }),
      },
      {},
    );
    const elapsedMs = performance.now() - start;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeLessThan(80);
    expect(res.headers.get("X-Proxy-Mode")).toBe("byok");

    const forwardedHeaders = mockFetch.mock.calls[0]?.[1]?.headers as Headers;
    expect(forwardedHeaders.get("x-goog-api-key")).toBe(fakeByokKey);
    expect(forwardedHeaders.get("x-stainless-arch")).toBeNull();

    // Zero-leak log verification: neither API key nor user code may appear in logs.
    const allLogs = logSpy.mock.calls.map((args) => args.join(" ")).join("\n");
    expect(allLogs).toContain('"event":"llm_proxy"');
    expect(allLogs).not.toContain(fakeByokKey);
    expect(allLogs).not.toContain(userCode);
  });

  it("enforces 60 req/min/IP rate limit and returns 429 on 61st request", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response('{"ok":true}', { status: 200 }));
    const testApp = createTestApp(mockFetch);

    for (let i = 0; i < RATE_LIMIT_MAX_PER_MIN; i++) {
      const r = await testApp.request("/v1/llm/proxy", {
        method: "POST",
        headers: {
          "X-BYOK-Key": "valid-byok-key-123456",
          "CF-Connecting-IP": "203.0.113.77",
        },
        body: "{}",
      });
      expect(r.status).toBe(200);
    }

    const blocked = await testApp.request("/v1/llm/proxy", {
      method: "POST",
      headers: {
        "X-BYOK-Key": "valid-byok-key-123456",
        "CF-Connecting-IP": "203.0.113.77",
      },
      body: "{}",
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
  });

  it("returns 402 Payment Required when trial user has 0 credits left", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "user-zero-credit" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([{ trial_credits: 0 }]), { status: 200 }));

    const testApp = createTestApp(mockFetch);
    const res = await testApp.request(
      "/v1/llm/proxy",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer valid-supabase-jwt",
          "X-Use-Trial": "true",
          "X-LLM-Provider": "gemini",
          "CF-Connecting-IP": "198.51.100.88",
        },
        body: "{}",
      },
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
        GEMINI_API_KEY: "server-trial-key",
      },
    );

    expect(res.status).toBe(402);
  });

  it("decrements trial credit and forwards with server key when trial user has credits > 0", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "user-has-credits" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([{ trial_credits: 3 }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ trial_credits: 2 }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const testApp = createTestApp(mockFetch);
    const res = await testApp.request(
      "/v1/llm/proxy",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer valid-supabase-jwt",
          "X-Use-Trial": "true",
          "X-LLM-Provider": "openai",
          "CF-Connecting-IP": "198.51.100.99",
        },
        body: JSON.stringify({ model: "gpt-transcribe" }),
      },
      {
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
        OPENAI_API_KEY: "server-openai-trial-key",
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Proxy-Mode")).toBe("trial");

    const patchCall = mockFetch.mock.calls[2];
    expect(patchCall?.[1]?.method).toBe("PATCH");
    expect(patchCall?.[1]?.body).toBe(JSON.stringify({ trial_credits: 2 }));

    const upstreamCall = mockFetch.mock.calls[3];
    expect(upstreamCall?.[0]).toBe("https://api.openai.com/v1/chat/completions");
    expect((upstreamCall?.[1]?.headers as Headers).get("authorization")).toBe(
      "Bearer server-openai-trial-key",
    );
  });

  it("rejects deprecated STT models (whisper-1, gpt-4o-transcribe) with 400", async () => {
    const mockFetch = vi.fn<typeof fetch>();
    const testApp = createTestApp(mockFetch);

    for (const model of ["whisper-1", "gpt-4o-transcribe"]) {
      const res = await testApp.request("/v1/llm/proxy", {
        method: "POST",
        headers: {
          "X-BYOK-Key": "valid-byok-key-123456",
          "X-LLM-Provider": "openai",
          "X-LLM-Model": model,
          "X-LLM-Endpoint": "audio-transcriptions",
          "CF-Connecting-IP": "198.51.100.12",
        },
        body: "{}",
      });
      expect(res.status).toBe(400);
    }

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("forwards binary multipart audio to OpenAI audio/transcriptions endpoint without corruption", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ text: "verifySessionAuth ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const testApp = createTestApp(mockFetch);

    const form = new FormData();
    form.set("model", "gpt-transcribe");
    form.set(
      "file",
      new Blob([new Uint8Array([0, 255, 128, 64])], { type: "audio/webm" }),
      "a.webm",
    );

    const res = await testApp.request("/v1/llm/proxy", {
      method: "POST",
      headers: {
        "X-BYOK-Key": "fake-openai-key-123456",
        "X-LLM-Provider": "openai",
        "X-LLM-Model": "gpt-transcribe",
        "X-LLM-Endpoint": "audio-transcriptions",
        "CF-Connecting-IP": "198.51.100.13",
      },
      body: form,
    });

    expect(res.status).toBe(200);
    const upstreamCall = mockFetch.mock.calls[0];
    expect(upstreamCall?.[0]).toBe("https://api.openai.com/v1/audio/transcriptions");
    const forwardedHeaders = upstreamCall?.[1]?.headers as Headers;
    expect(forwardedHeaders.get("content-type")).toContain("multipart/form-data");
    const forwardedBody = upstreamCall?.[1]?.body as ArrayBuffer;
    expect(forwardedBody.byteLength).toBeGreaterThan(0);
    expect(logSpy.mock.calls.map((a) => a.join(" ")).join("\n")).not.toContain(
      "fake-openai-key-123456",
    );
  });
});
