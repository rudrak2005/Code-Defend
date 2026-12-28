import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

function makeRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/v1/defend/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const VALID_SLICE = {
  filePath: "src/auth/verify.ts",
  name: "verifySessionAuth",
  startLine: 5,
  endLine: 15,
  code: `const secret = "${["ghp", "_FakeRouteSecretKey1234567890AbCd"].join("")}";\nreturn Boolean(token && secret);`,
};

describe("POST /api/v1/defend/grade", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalGeminiKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns 400 when primaryTranscript or curveballAnswer is missing", async () => {
    const res = await POST(
      makeRequest({
        slices: [VALID_SLICE],
        primaryTranscript: "",
        curveballQuestion: "What fails?",
        curveballLineRef: 6,
        curveballAnswer: "Nothing",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 401 when neither X-BYOK-Key nor GEMINI_API_KEY is configured", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      makeRequest({
        slices: [VALID_SLICE],
        primaryTranscript: "Checks token and fails closed.",
        curveballQuestion: "What if token is empty?",
        curveballLineRef: 6,
        curveballAnswer: "Returns false immediately.",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 401 when unauthenticated even if GEMINI_API_KEY is configured", async () => {
    process.env.GEMINI_API_KEY = "server-secret-key-12345";
    const res = await POST(
      makeRequest({
        slices: [VALID_SLICE],
        primaryTranscript: "Checks token and fails closed.",
        curveballQuestion: "What if token is empty?",
        curveballLineRef: 6,
        curveballAnswer: "Returns false immediately.",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("redacts secrets before outbound call and returns deterministic grade + passed verdict", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent_score: 90,
                      edge_case_score: 85,
                      curveball_score: 88,
                      security_score: 80,
                      overall_score: 12, // Must be ignored in favor of deterministic math!
                      passed: false, // Must be ignored!
                      weak_concepts: ["Hardcoded Secret Risk"],
                      feedback_bullets: ["Clear fail-closed trace."],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock;

    const res = await POST(
      makeRequest(
        {
          slices: [VALID_SLICE],
          primaryTranscript: "It validates token presence and fails closed.",
          primaryMode: "voice",
          curveballQuestion: "What happens if token is empty?",
          curveballLineRef: 6,
          curveballAnswer: "Boolean(token && secret) returns false.",
        },
        { "x-byok-key": "fake-gemini-key-123456" },
      ),
    );

    expect(res.status).toBe(200);
    const sentBody = String(fetchMock.mock.calls[0]?.[1]?.body ?? "");
    expect(sentBody).toContain("[REDACTED_SECRET]");
    expect(sentBody).not.toContain("_FakeRouteSecretKey");

    const body = (await res.json()) as {
      grade: {
        overall_score: number;
        passed: boolean;
        weak_concepts: string[];
      };
      temperature: number;
    };
    // 0.25*90 + 0.25*85 + 0.30*88 + 0.20*80 = 22.5 + 21.25 + 26.4 + 16 = 86.15 -> 86
    expect(body.grade.overall_score).toBe(86);
    expect(body.grade.passed).toBe(true);
    expect(body.grade.weak_concepts).toEqual(["hardcoded-secret-risk"]);
    expect(body.temperature).toBe(0.1);
  });
});
