import { describe, expect, it } from "vitest";
import {
  autoDetectChangedLines,
  extractFilesFromDiff,
  parsePrUrl,
  previewRedactedSecrets,
} from "./diff-auto-detect";
import { DEMO_SAMPLE_CODE, gradeDemoDefense } from "./demo-mode";

describe("diff-auto-detect", () => {
  it("parses full GitHub PR URLs and shorthand", () => {
    expect(parsePrUrl("https://github.com/octocat/hello-world/pull/42")).toEqual({
      owner: "octocat",
      repo: "hello-world",
      prNumber: 42,
    });
    expect(parsePrUrl("https://github.com/octocat/hello-world/pull/42/files")).toEqual({
      owner: "octocat",
      repo: "hello-world",
      prNumber: 42,
    });
    expect(parsePrUrl("octocat/hello-world#7")).toEqual({
      owner: "octocat",
      repo: "hello-world",
      prNumber: 7,
    });
    expect(parsePrUrl("not-a-pr")).toBeNull();
  });

  it("extracts files and changed lines from a unified diff", () => {
    const diff = [
      "diff --git a/src/auth.ts b/src/auth.ts",
      "--- a/src/auth.ts",
      "+++ b/src/auth.ts",
      "@@ -1,3 +1,4 @@",
      " export function ok() {",
      "-  return false;",
      "+  const secret = 'abc';",
      "+  return true;",
      " }",
    ].join("\n");

    const files = extractFilesFromDiff(diff);
    expect(files).toHaveLength(1);
    expect(files[0]?.filePath).toBe("src/auth.ts");
    expect(files[0]?.changedLines).toEqual([2, 3]);
    expect(files[0]?.code).toContain("const secret = 'abc';");
  });

  it("auto-detects high-signal lines from raw code without manual line numbers", () => {
    const detected = autoDetectChangedLines(DEMO_SAMPLE_CODE, 4);
    expect(detected.length).toBeGreaterThan(0);
    expect(detected).toContain(6);
  });

  it("returns masked preview for hidden secrets", () => {
    const preview = previewRedactedSecrets(DEMO_SAMPLE_CODE);
    expect(preview.count).toBeGreaterThanOrEqual(1);
    expect(preview.previews[0]?.lineNumber).toBe(6);
    expect(preview.previews[0]?.maskedBefore).not.toContain("9876543210");
    expect(preview.previews[0]?.after).toBe("[REDACTED_SECRET]");
  });
});

describe("demo-mode grading", () => {
  it("grades a strong answer as passing with area reasons and a sample answer", () => {
    const result = gradeDemoDefense(
      "This checks if the user role is admin or owner and token starts with jwt_ and length > 20. Empty roles or undefined token return false, and catch swallows errors. Hardcoding fallbackSecret is a security risk and it should come from env with real JWT signature verification.",
      "It returns true because the fake token starts with jwt_ and is long enough. Fix it by verifying the JWT signature with a real secret from env.",
    );

    expect(result.passed).toBe(true);
    expect(result.overall_score).toBeGreaterThanOrEqual(75);
    expect(result.area_reasons?.intent).toBeTruthy();
    expect(result.sample_answer).toBeTruthy();
  });
});
