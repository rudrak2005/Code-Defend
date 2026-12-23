import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NORMAL_CODE_FIXTURES,
  SYNTHETIC_SECRET_FIXTURES,
} from "../../../tests/accuracy-fixtures/secrets/golden-secrets";
import {
  AstParserEngine,
  computeShannonEntropy,
  createAstWorkerHandler,
  REDACTED_SECRET_PLACEHOLDER,
  redactSecrets,
  SHANNON_ENTROPY_THRESHOLD,
} from "./index";

const WASM_DIR = resolve(__dirname, "../../../apps/web/public/wasm");

describe("@codedefend/ast-engine hybrid secret & PII redactor", () => {
  const engine = new AstParserEngine();

  beforeAll(async () => {
    await engine.init({ wasmBasePath: WASM_DIR });
  });

  afterAll(() => {
    engine.dispose();
  });

  it("computes Shannon entropy accurately", () => {
    expect(computeShannonEntropy("")).toBe(0);
    expect(computeShannonEntropy("aaaaaaaaaa")).toBe(0);
    expect(computeShannonEntropy("9fK2mP7qX4vZ8bN1cR6tW3yL5dH0jS")).toBeGreaterThan(
      SHANNON_ENTROPY_THRESHOLD,
    );
  });

  it("achieves 100% secret recall across 20 synthetic secret fixtures", () => {
    let caught = 0;

    for (const fixture of SYNTHETIC_SECRET_FIXTURES) {
      const result = redactSecrets(fixture.code);
      const leaked = result.redactedCode.includes(fixture.secretFragment);
      expect(leaked, `SECRET LEAKED in ${fixture.id}`).toBe(false);
      expect(result.redactedCode, fixture.id).toContain(REDACTED_SECRET_PLACEHOLDER);
      if (!leaked) caught++;
    }

    const recall = caught / SYNTHETIC_SECRET_FIXTURES.length;
    expect(recall).toBe(1.0);
  });

  it("keeps false positive rate < 5% across 20 normal code strings", () => {
    let falsePositives = 0;

    for (const fixture of NORMAL_CODE_FIXTURES) {
      const result = redactSecrets(fixture.code);
      if (result.redactionCount > 0) {
        falsePositives++;
      }
    }

    const fpr = falsePositives / NORMAL_CODE_FIXTURES.length;
    expect(fpr).toBeLessThan(0.05);
    expect(falsePositives).toBe(0);
  });

  it("redacts high-entropy secrets using Tree-sitter AST variable context (TS + Python)", async () => {
    const tsCode = [
      'const className = "flex items-center justify-between gap-4 rounded-xl bg-zinc-900 p-6";',
      'const signingSecret = "8hK3mP9qX2vZ5bN7cR4tW1yL6dH0jS";',
    ].join("\n");

    const pyCode = [
      'ui_label = "Authentication verification completed successfully"',
      'hmac_secret = "7gJ2nM8pW4xC6vB9kQ3rT5yU1zA0eF"',
    ].join("\n");

    const tsParsed = await engine.parse(tsCode, "typescript");
    const pyParsed = await engine.parse(pyCode, "python");
    try {
      const tsRes = redactSecrets(tsCode, tsParsed.tree);
      expect(tsRes.redactedCode).toContain("flex items-center justify-between");
      expect(tsRes.redactedCode).not.toContain("8hK3mP9qX2vZ5bN7cR4tW1yL6dH0jS");
      expect(tsRes.redactedCode).toContain(REDACTED_SECRET_PLACEHOLDER);

      const pyRes = redactSecrets(pyCode, pyParsed.tree);
      expect(pyRes.redactedCode).toContain("Authentication verification completed");
      expect(pyRes.redactedCode).not.toContain("7gJ2nM8pW4xC6vB9kQ3rT5yU1zA0eF");
      expect(pyRes.redactedCode).toContain(REDACTED_SECRET_PLACEHOLDER);
    } finally {
      tsParsed.tree.delete();
      pyParsed.tree.delete();
    }
  });

  it("supports REDACT messages inside the Web Worker handler", async () => {
    const handler = createAstWorkerHandler(WASM_DIR);
    try {
      const fakeSecret = ["ghp", "_1a2B3c4D5e6F7g8H9i0J1k2L3m4N5o6P7q8R"].join("");
      const res = await handler.handle({
        id: "redact-1",
        type: "REDACT",
        filePath: "src/config.ts",
        code: `export const token = "${fakeSecret}";`,
      });

      expect(res.ok).toBe(true);
      if (res.ok && res.type === "REDACT") {
        expect(res.result.redactionCount).toBe(1);
        expect(res.result.redactedCode).not.toContain(fakeSecret);
        expect(res.result.redactedCode).toContain(REDACTED_SECRET_PLACEHOLDER);
      }
    } finally {
      handler.dispose();
    }
  });
});
