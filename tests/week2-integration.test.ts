import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AST_ENGINE_MAX_TOKENS,
  AstParserEngine,
  detectLanguageFromPath,
  REDACTED_SECRET_PLACEHOLDER,
  redactSecrets,
  sliceDiffScopes,
} from "@codedefend/ast-engine";
import { generateProbes } from "@codedefend/rubric";

const WASM_DIR = resolve(__dirname, "../apps/web/public/wasm");

describe("Week 2 Integration Gate (AST -> Rank -> Redact -> 3 Probes + Curveball)", () => {
  const engine = new AstParserEngine();

  beforeAll(async () => {
    await engine.init({ wasmBasePath: WASM_DIR });
  });

  afterAll(() => {
    engine.dispose();
  });

  it("runs 5 diverse PRs (TS, React TSX, Python, Auth w/ secret, 1000-line PR) under 4s with zero secret leaks", async () => {
    const fakeSecret = ["ghp", "_Week2LeakCheckSecret1234567890AbCdEf"].join("");

    const thousandLines = Array.from(
      { length: 125 },
      (_, i) =>
        `export function fn_${i}(x: number): number {\n  if (x > ${i}) {\n    if (x % 2 === 0) {\n      return x * 2;\n    }\n  }\n  return x;\n}`,
    ).join("\n");

    const prCases = [
      {
        id: "ts-checkout",
        filePath: "src/checkout.ts",
        code: "export function computeTotal(amount: number, feePct: number): number {\n  if (amount <= 0) return 0;\n  return Math.round(amount * (1 + feePct));\n}",
        changedLines: [2],
        expectedTop: "computeTotal",
        hasSecret: false,
      },
      {
        id: "react-tsx",
        filePath: "src/Badge.tsx",
        code: "export function Badge({ score }: { score: number }) {\n  const ok = score >= 75;\n  return <span>{ok ? 'Verified' : 'Pending'}</span>;\n}",
        changedLines: [2],
        expectedTop: "Badge",
        hasSecret: false,
      },
      {
        id: "python-guard",
        filePath: "app/guard.py",
        code: "def check_access(user, role):\n    if not user:\n        return False\n    return role in user.roles\n",
        changedLines: [2],
        expectedTop: "check_access",
        hasSecret: false,
      },
      {
        id: "auth-with-secret",
        filePath: "src/auth.ts",
        code: `export function getVer() { return '1'; }\nexport function authCheck(token: string) {\n  const fallback = "${fakeSecret}";\n  if (!token) return false;\n  for (let i = 0; i < 3; i++) {\n    if (token.length > i && fallback.length > 0) return true;\n  }\n  return false;\n}`,
        changedLines: [1, 4],
        expectedTop: "authCheck",
        hasSecret: true,
      },
      {
        id: "large-1000-line-ts",
        filePath: "src/large.ts",
        code: thousandLines,
        changedLines: [400],
        expectedTop: null,
        hasSecret: false,
      },
    ];

    let groundedCount = 0;

    for (const pr of prCases) {
      const start = performance.now();
      const lang = detectLanguageFromPath(pr.filePath);
      if (!lang) throw new Error(`Unsupported file: ${pr.filePath}`);

      const parsed = await engine.parse(pr.code, lang);
      try {
        const sliced = sliceDiffScopes({
          filePath: pr.filePath,
          sourceCode: pr.code,
          changedLines: pr.changedLines,
          tree: parsed.tree,
          language: lang,
          maxTokens: AST_ENGINE_MAX_TOKENS,
        });

        expect(sliced.totalTokens, pr.id).toBeLessThanOrEqual(AST_ENGINE_MAX_TOKENS);
        const topTwo = sliced.slices.slice(0, 2);
        expect(topTwo.length, pr.id).toBeGreaterThan(0);

        if (pr.expectedTop) {
          expect(topTwo[0]?.name, pr.id).toBe(pr.expectedTop);
        }

        const redactedSlices = topTwo.map((s) => {
          const r = redactSecrets(s.code);
          if (pr.hasSecret) {
            expect(r.redactedCode, pr.id).not.toContain(fakeSecret);
            expect(r.redactedCode, pr.id).toContain(REDACTED_SECRET_PLACEHOLDER);
          }
          return {
            filePath: s.filePath,
            name: s.name,
            startLine: s.startLine,
            endLine: s.endLine,
            code: r.redactedCode,
            complexityScore: s.complexityScore,
          };
        });

        const top = redactedSlices[0];
        if (!top) throw new Error("Expected top slice");

        const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
          const sentPayload = String(init?.body ?? "");
          // Zero raw secrets allowed in outbound network payload!
          expect(sentPayload, pr.id).not.toContain(fakeSecret);

          const validResponse = {
            probes: [
              {
                id: "p1",
                line_ref: top.startLine,
                question: `Why is \`${top.name}\` structured this way for incoming inputs?`,
                focus_area: "intent_and_data_flow",
              },
              {
                id: "p2",
                line_ref: top.endLine,
                question: `What edge case could break \`${top.name}\` on null or empty input?`,
                focus_area: "edge_cases_and_failure_modes",
              },
              {
                id: "p3",
                line_ref: top.startLine,
                question: `What security tradeoff exists in \`${top.name}\`?`,
                focus_area: "tradeoffs_and_security",
              },
            ],
            curveball: {
              line_ref: top.endLine,
              counterfactual_question: `If the branch in \`${top.name}\` were inverted, what fails first?`,
            },
          };

          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(validResponse) }] } }],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        });

        const out = await generateProbes({
          slices: redactedSlices,
          apiKey: "mock-key",
          fetchImpl: mockFetch,
        });

        const elapsedMs = performance.now() - start;
        expect(elapsedMs, pr.id).toBeLessThan(4000);
        expect(out.payload.probes, pr.id).toHaveLength(3);
        if (out.grounding.grounded) groundedCount++;
      } finally {
        parsed.tree.delete();
      }
    }

    expect(groundedCount / prCases.length).toBeGreaterThanOrEqual(0.9);
    expect(groundedCount).toBe(5);
  });
});
