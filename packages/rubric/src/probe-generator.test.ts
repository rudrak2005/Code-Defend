import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PROBE_MODEL,
  generateProbes,
  parseProbeGenerationJson,
  stripMarkdownJsonFences,
  verifyProbeGrounding,
  type CodeSliceForProbes,
} from "./index";

const SAMPLE_SLICE: CodeSliceForProbes = {
  filePath: "src/auth/jwt.ts",
  name: "verifyJwtExpiry",
  startLine: 10,
  endLine: 22,
  code: [
    "export function verifyJwtExpiry(token: string, nowSec: number): boolean {",
    "  if (!token) return false;",
    "  const parts = token.split('.');",
    "  if (parts.length !== 3) return false;",
    "  const exp = Number(parts[1]);",
    "  return exp > nowSec;",
    "}",
  ].join("\n"),
};

function makeValidJson(lineRef = 11) {
  return JSON.stringify({
    probes: [
      {
        id: "p1",
        line_ref: lineRef,
        question: "Why does `verifyJwtExpiry` return false early when `token` is empty?",
        focus_area: "intent_and_data_flow",
      },
      {
        id: "p2",
        line_ref: lineRef + 3,
        question: "What happens to `exp` if `parts` contains a non-numeric string value?",
        focus_area: "edge_cases_and_failure_modes",
      },
      {
        id: "p3",
        line_ref: lineRef + 4,
        question: "Why compare `exp` directly against `nowSec` without a clock-skew leeway?",
        focus_area: "tradeoffs_and_security",
      },
    ],
    curveball: {
      line_ref: lineRef + 4,
      counterfactual_question: "If `exp` evaluates to NaN, what does `verifyJwtExpiry` return?",
    },
  });
}

describe("@codedefend/rubric probe generator & AST grounding", () => {
  it("strips markdown JSON fences cleanly", () => {
    const fenced = '```json\n{"ok":true}\n```';
    expect(stripMarkdownJsonFences(fenced)).toBe('{"ok":true}');
  });

  it("enforces strict Zod schema (exactly 3 probes + 1 curveball)", () => {
    const valid = parseProbeGenerationJson(makeValidJson(10));
    expect(valid.probes).toHaveLength(3);
    expect(valid.curveball.line_ref).toBe(14);

    // Reject 2 probes
    const twoProbes = JSON.parse(makeValidJson(10)) as { probes: unknown[] };
    twoProbes.probes = twoProbes.probes.slice(0, 2);
    expect(() => parseProbeGenerationJson(JSON.stringify(twoProbes))).toThrow();

    // Reject invalid line_ref = 0
    expect(() => parseProbeGenerationJson(makeValidJson(0))).toThrow();
  });

  it("passes 100% grounding for valid refs/identifiers and catches hallucinations", () => {
    const valid = parseProbeGenerationJson(makeValidJson(10));
    const okResult = verifyProbeGrounding(valid, [SAMPLE_SLICE]);
    expect(okResult.grounded).toBe(true);
    expect(okResult.groundingScore).toBe(1);
    expect(okResult.invalidLineRefs).toEqual([]);
    expect(okResult.hallucinatedIdentifiers).toEqual([]);

    const bad = parseProbeGenerationJson(
      JSON.stringify({
        probes: [
          {
            id: "p1",
            line_ref: 999,
            question: "Why does `ghostVariable` get mutated inside `verifyJwtExpiry`?",
            focus_area: "intent_and_data_flow",
          },
          {
            id: "p2",
            line_ref: 12,
            question: "What happens if `parts` has fewer than three segments here?",
            focus_area: "edge_cases_and_failure_modes",
          },
          {
            id: "p3",
            line_ref: 14,
            question: "Why compare `exp` directly against `nowSec` here?",
            focus_area: "tradeoffs_and_security",
          },
        ],
        curveball: {
          line_ref: 14,
          counterfactual_question: "If `fakeHelper` throws an exception, what breaks first?",
        },
      }),
    );

    const badResult = verifyProbeGrounding(bad, [SAMPLE_SLICE]);
    expect(badResult.grounded).toBe(false);
    expect(badResult.invalidLineRefs).toEqual([999]);
    expect(badResult.hallucinatedIdentifiers).toEqual(["ghostVariable", "fakeHelper"]);
  });

  it("routes requests via Edge Worker BYOK proxy with structured JSON output", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: `\`\`\`json\n${makeValidJson(10)}\n\`\`\`` }],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ) as unknown as Response,
    );

    const out = await generateProbes({
      slices: [SAMPLE_SLICE],
      proxyUrl: "http://localhost:8787/v1/llm/proxy",
      apiKey: "fake-byok-key-123456",
      fetchImpl: mockFetch,
    });

    expect(out.model).toBe(DEFAULT_PROBE_MODEL);
    expect(out.payload.probes).toHaveLength(3);
    expect(out.grounding.grounded).toBe(true);
    expect(out.grounding.groundingScore).toBe(1);

    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:8787/v1/llm/proxy");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-BYOK-Key"]).toBe("fake-byok-key-123456");
    expect(headers["X-LLM-Provider"]).toBe("gemini");
    expect(headers["X-LLM-Model"]).toBe(DEFAULT_PROBE_MODEL);
  });
});
