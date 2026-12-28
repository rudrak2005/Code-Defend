import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateProbes = vi.fn();

vi.mock("@codedefend/rubric", () => ({
  generateProbes: (...args: unknown[]) => mockGenerateProbes(...args),
}));

import { POST } from "./route";

describe("POST /api/v1/defend/probes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GEMINI_API_KEY;
  });

  it("returns 400 when slices are missing or invalid", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/defend/probes", {
      method: "POST",
      body: JSON.stringify({ slices: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 401 when neither X-BYOK-Key nor server GEMINI_API_KEY is available", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/defend/probes", {
      method: "POST",
      body: JSON.stringify({
        slices: [
          { filePath: "src/a.ts", name: "fn", startLine: 1, endLine: 3, code: "function fn(){}" },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when unauthenticated even if server GEMINI_API_KEY is set", async () => {
    process.env.GEMINI_API_KEY = "server-secret-key-12345";
    const req = new NextRequest("http://localhost:3000/api/v1/defend/probes", {
      method: "POST",
      body: JSON.stringify({
        slices: [
          { filePath: "src/a.ts", name: "fn", startLine: 1, endLine: 3, code: "function fn(){}" },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("redacts secrets server-side (defense-in-depth) before forwarding to generateProbes", async () => {
    const fakeSecret = ["ghp", "_FakeDefenseInDepthSecret99887766554433"].join("");
    mockGenerateProbes.mockResolvedValue({
      payload: {
        probes: [
          {
            id: "p1",
            line_ref: 1,
            question: "Why check token?",
            focus_area: "intent_and_data_flow",
          },
          {
            id: "p2",
            line_ref: 2,
            question: "What if null?",
            focus_area: "edge_cases_and_failure_modes",
          },
          {
            id: "p3",
            line_ref: 3,
            question: "Security tradeoff?",
            focus_area: "tradeoffs_and_security",
          },
        ],
        curveball: { line_ref: 2, counterfactual_question: "If inverted, what breaks?" },
      },
      grounding: {
        grounded: true,
        groundingScore: 1,
        passedChecks: 4,
        totalChecks: 4,
        invalidLineRefs: [],
        hallucinatedIdentifiers: [],
      },
      model: "gemini-3.1-flash-lite",
      latencyMs: 320,
    });

    const req = new NextRequest("http://localhost:3000/api/v1/defend/probes", {
      method: "POST",
      headers: { "x-byok-key": "user-byok-key-123456" },
      body: JSON.stringify({
        slices: [
          {
            filePath: "src/auth.ts",
            name: "auth",
            startLine: 1,
            endLine: 3,
            code: `function auth() {\n  const t = "${fakeSecret}";\n  return Boolean(t);\n}`,
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const callArg = mockGenerateProbes.mock.calls[0]?.[0] as {
      slices: Array<{ code: string }>;
      apiKey: string;
    };
    expect(callArg.apiKey).toBe("user-byok-key-123456");
    expect(callArg.slices[0]?.code).not.toContain(fakeSecret);
    expect(callArg.slices[0]?.code).toContain("[REDACTED_SECRET]");

    const body = (await res.json()) as { redactedCount: number };
    expect(body.redactedCount).toBe(1);
  });
});
