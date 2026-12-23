import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GOLDEN_PR_FIXTURES } from "../../../tests/accuracy-fixtures/diffs/golden-prs";
import {
  AST_ENGINE_MAX_TOKENS,
  AstParserEngine,
  buildNwsPrefixSum,
  createAstWorkerHandler,
  detectLanguageFromPath,
  estimateTokensFromNws,
  lookupNwsCount,
  parseUnifiedDiffHunks,
  sliceDiffScopes,
} from "./index";

const WASM_DIR = resolve(__dirname, "../../../apps/web/public/wasm");

describe("@codedefend/ast-engine diff-to-AST scope slicer & NWS chunker", () => {
  const engine = new AstParserEngine();

  beforeAll(async () => {
    await engine.init({ wasmBasePath: WASM_DIR });
  });

  afterAll(() => {
    engine.dispose();
  });

  it("computes O(1) NWS prefix-sum character counts accurately", () => {
    const sample = "fn a() {\n  return 1 + 2;\n}";
    const prefix = buildNwsPrefixSum(sample);
    const totalNws = lookupNwsCount(prefix, 0, sample.length);
    const expectedNws = sample.replace(/\s+/g, "").length;
    expect(totalNws).toBe(expectedNws);
    expect(estimateTokensFromNws(totalNws)).toBe(Math.ceil(expectedNws / 3));
  });

  it("parses multi-file unified diff hunks including pure deletions", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -10,0 +10,2 @@",
      "+const x = 1;",
      "+const y = 2;",
      "@@ -20,2 +22,0 @@",
      "-const old1 = 1;",
      "-const old2 = 2;",
    ].join("\n");

    const hunks = parseUnifiedDiffHunks(diff);
    expect(hunks).toEqual([
      {
        filePath: "src/a.ts",
        changedLines: [10, 11, 22],
      },
    ]);
  });

  it("achieves >= 95% scope extraction accuracy across 10 golden PRs and stays <= 1,500 tokens", async () => {
    let correct = 0;

    for (const fixture of GOLDEN_PR_FIXTURES) {
      const language = detectLanguageFromPath(fixture.filePath);
      if (!language) {
        throw new Error(`Unsupported fixture file: ${fixture.filePath}`);
      }

      const hunks = parseUnifiedDiffHunks(fixture.unifiedDiff);
      const changedLines = hunks[0]?.changedLines ?? [];
      expect(changedLines.length, fixture.id).toBeGreaterThan(0);

      const parsed = await engine.parse(fixture.sourceCode, language);
      try {
        const packed = sliceDiffScopes({
          filePath: fixture.filePath,
          sourceCode: fixture.sourceCode,
          changedLines,
          tree: parsed.tree,
          language,
          maxTokens: AST_ENGINE_MAX_TOKENS,
        });

        expect(packed.totalTokens, fixture.id).toBeLessThanOrEqual(AST_ENGINE_MAX_TOKENS);
        expect(packed.slices.length, fixture.id).toBeGreaterThan(0);

        const actualNames = packed.slices.map((s) => s.name);
        const matchesExpected =
          fixture.expectedScopeNames.every((name) => actualNames.includes(name)) &&
          actualNames.length === fixture.expectedScopeNames.length;

        if (fixture.expectFallback) {
          expect(packed.slices[0]?.isFallback, fixture.id).toBe(true);
        }

        if (matchesExpected) {
          correct++;
        }
      } finally {
        parsed.tree.delete();
      }
    }

    const accuracy = correct / GOLDEN_PR_FIXTURES.length;
    expect(accuracy).toBeGreaterThanOrEqual(0.95);
    expect(correct).toBe(10);
  });

  it("packs multiple functions within token budget and truncates giant functions to <= maxTokens", async () => {
    const bigBodyLines = Array.from(
      { length: 220 },
      (_, i) => `  const val_${i} = computeSomethingImportant(${i}, "payload_${i}");`,
    );
    const source = [
      "export function giantFn(seed: number): number {",
      ...bigBodyLines,
      "  return seed;",
      "}",
      "export function secondFn(x: number): number {",
      "  return x + 1;",
      "}",
    ].join("\n");

    const parsed = await engine.parse(source, "typescript");
    try {
      const packed = sliceDiffScopes({
        filePath: "src/big.ts",
        sourceCode: source,
        changedLines: [120, 226],
        tree: parsed.tree,
        language: "typescript",
        maxTokens: 200,
      });

      expect(packed.totalTokens).toBeLessThanOrEqual(200);
      expect(packed.slices).toHaveLength(1);
      expect(packed.slices[0]?.name).toBe("giantFn");
      expect(packed.slices[0]?.code).toContain("val_118");
      expect(packed.droppedSlices.map((d) => d.name)).toEqual(["secondFn"]);
    } finally {
      parsed.tree.delete();
    }
  });

  it("supports SLICE messages inside the Web Worker handler", async () => {
    const handler = createAstWorkerHandler(WASM_DIR);
    try {
      const res = await handler.handle({
        id: "slice-1",
        type: "SLICE",
        filePath: "src/auth.ts",
        code: "export function checkToken(t: string): boolean {\n  return t.startsWith('cd_');\n}\n",
        changedLines: [2],
      });

      expect(res.ok).toBe(true);
      if (res.ok && res.type === "SLICE") {
        expect(res.result.slices).toHaveLength(1);
        expect(res.result.slices[0]?.name).toBe("checkToken");
        expect(res.result.totalTokens).toBeLessThanOrEqual(AST_ENGINE_MAX_TOKENS);
      }
    } finally {
      handler.dispose();
    }
  });
});
