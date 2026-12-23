import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GOLDEN_RANKING_PR_FIXTURES } from "../../../tests/accuracy-fixtures/diffs/golden-ranking-prs";
import {
  AstParserEngine,
  computeCognitiveComplexity,
  detectLanguageFromPath,
  rankSlicesByRisk,
  SECURITY_WEIGHT_BONUS,
  sliceDiffScopes,
} from "./index";

const WASM_DIR = resolve(__dirname, "../../../apps/web/public/wasm");

describe("@codedefend/ast-engine cognitive complexity & security risk ranker", () => {
  const engine = new AstParserEngine();

  beforeAll(async () => {
    await engine.init({ wasmBasePath: WASM_DIR });
  });

  afterAll(() => {
    engine.dispose();
  });

  it("scores simple getter at 0 and nested auth middleware >= 10 (+3 security weight)", async () => {
    const getterCode = "export function getName(): string { return 'codedefend'; }";
    const middlewareCode = [
      "export async function authMiddleware(req: { token?: string; roles: string[] }): Promise<boolean> {",
      "  try {",
      "    if (!req.token) {",
      "      return false;",
      "    }",
      "    for (const role of req.roles) {",
      "      if (role === 'admin' || role === 'owner') {",
      "        if (req.token.startsWith('jwt_')) {",
      "          if (req.token.length > 20) {",
      "            return true;",
      "          }",
      "        }",
      "      }",
      "    }",
      "    return false;",
      "  } catch {",
      "    return false;",
      "  }",
      "}",
    ].join("\n");

    const getterTree = await engine.parse(getterCode, "typescript");
    const mwTree = await engine.parse(middlewareCode, "typescript");
    try {
      const getterScore = computeCognitiveComplexity(getterTree.tree.rootNode, {
        functionName: "getName",
        language: "typescript",
      });
      expect(getterScore.cognitiveComplexity).toBe(0);
      expect(getterScore.securityWeight).toBe(0);
      expect(getterScore.totalScore).toBe(0);

      const mwScore = computeCognitiveComplexity(mwTree.tree.rootNode, {
        functionName: "authMiddleware",
        language: "typescript",
      });
      expect(mwScore.cognitiveComplexity).toBeGreaterThanOrEqual(10);
      expect(mwScore.securityWeight).toBe(SECURITY_WEIGHT_BONUS);
      expect(mwScore.securityHits).toContain("auth");
      expect(mwScore.securityHits).toContain("jwt");
      expect(mwScore.totalScore).toBe(mwScore.cognitiveComplexity + SECURITY_WEIGHT_BONUS);
    } finally {
      getterTree.tree.delete();
      mwTree.tree.delete();
    }
  });

  it("increments nesting depth inside .map() callback and decrements cleanly afterward", async () => {
    const code = [
      "export function transform(items: number[], fallback: boolean): number[] {",
      "  const out = items.map((item) => {",
      "    if (item > 0) {", // depth 1 inside callback -> +2 (1 + 1)
      "      return item * 2;",
      "    }",
      "    return 0;",
      "  });",
      "  if (fallback) {", // back to depth 0 after callback exits -> +1 (NOT +2)
      "    return [];",
      "  }",
      "  return out;",
      "}",
    ].join("\n");

    const parsed = await engine.parse(code, "typescript");
    try {
      const result = computeCognitiveComplexity(parsed.tree.rootNode, {
        functionName: "transform",
        language: "typescript",
      });
      expect(result.cognitiveComplexity).toBe(3); // 2 (nested if) + 1 (outer if after callback)
    } finally {
      parsed.tree.delete();
    }
  });

  it("counts logical operator sequences and direct recursion accurately", async () => {
    const logicalSame =
      "export function f(a: boolean, b: boolean, c: boolean) { return a && b && c; }";
    const logicalMixed =
      "export function g(a: boolean, b: boolean, c: boolean) { return (a && b) || c; }";
    const recursive =
      "export function fact(n: number): number { return n <= 1 ? 1 : n * fact(n - 1); }";

    const t1 = await engine.parse(logicalSame, "typescript");
    const t2 = await engine.parse(logicalMixed, "typescript");
    const t3 = await engine.parse(recursive, "typescript");
    try {
      expect(
        computeCognitiveComplexity(t1.tree.rootNode, { functionName: "f", language: "typescript" })
          .cognitiveComplexity,
      ).toBe(1);
      expect(
        computeCognitiveComplexity(t2.tree.rootNode, { functionName: "g", language: "typescript" })
          .cognitiveComplexity,
      ).toBe(2);
      expect(
        computeCognitiveComplexity(t3.tree.rootNode, {
          functionName: "fact",
          language: "typescript",
        }).cognitiveComplexity,
      ).toBe(2); // +1 ternary + 1 recursion
    } finally {
      t1.tree.delete();
      t2.tree.delete();
      t3.tree.delete();
    }
  });

  it("achieves >= 90% ranking precision across 10 multi-function golden PRs", async () => {
    let exactTopMatches = 0;

    for (const fixture of GOLDEN_RANKING_PR_FIXTURES) {
      const language = detectLanguageFromPath(fixture.filePath);
      if (!language) {
        throw new Error(`Unsupported fixture language: ${fixture.filePath}`);
      }

      const parsed = await engine.parse(fixture.sourceCode, language);
      try {
        const sliced = sliceDiffScopes({
          filePath: fixture.filePath,
          sourceCode: fixture.sourceCode,
          changedLines: fixture.changedLines,
          tree: parsed.tree,
          language,
        });

        const { ranked, topSlices } = rankSlicesByRisk(sliced.slices, 2);
        expect(ranked.length, fixture.id).toBeGreaterThanOrEqual(2);
        expect(topSlices.length, fixture.id).toBeLessThanOrEqual(2);

        if (ranked[0]?.name === fixture.expectedTopFunction) {
          exactTopMatches++;
        }
      } finally {
        parsed.tree.delete();
      }
    }

    const precision = exactTopMatches / GOLDEN_RANKING_PR_FIXTURES.length;
    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(exactTopMatches).toBe(10);
  });
});
