import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AstParserEngine,
  createAstWorkerHandler,
  detectLanguageFromPath,
  getGrammarWasmFilename,
} from "./index";

const WASM_DIR = resolve(__dirname, "../../../apps/web/public/wasm");

function generateThousandLineTsFile(): string {
  const blocks: string[] = [];
  for (let i = 0; i < 125; i++) {
    blocks.push(
      `export function computeRisk_${i}(input: number, flag: boolean): number {`,
      `  if (flag && input > ${i}) {`,
      `    let total = 0;`,
      `    for (let j = 0; j < 5; j++) {`,
      `      total += input + j;`,
      `    }`,
      `    return total;`,
      `  }`,
      `  return input * 2;`,
      `}`,
    );
  }
  return blocks.join("\n");
}

describe("@codedefend/ast-engine web-tree-sitter WASM parser", () => {
  const engine = new AstParserEngine();

  beforeAll(async () => {
    await engine.init({ wasmBasePath: WASM_DIR });
  });

  afterAll(() => {
    engine.dispose();
  });

  it("detects supported languages by file extension", () => {
    expect(detectLanguageFromPath("src/Button.tsx")).toBe("tsx");
    expect(detectLanguageFromPath("src/auth.ts")).toBe("typescript");
    expect(detectLanguageFromPath("src/mod.mts")).toBe("typescript");
    expect(detectLanguageFromPath("src/app.js")).toBe("javascript");
    expect(detectLanguageFromPath("src/view.jsx")).toBe("javascript");
    expect(detectLanguageFromPath("api/worker.py")).toBe("python");
    expect(detectLanguageFromPath("README.md")).toBeNull();
    expect(detectLanguageFromPath("pnpm-lock.yaml")).toBeNull();
    expect(getGrammarWasmFilename("tsx")).toBe("tree-sitter-tsx.wasm");
    expect(getGrammarWasmFilename("python")).toBe("tree-sitter-python.wasm");
  });

  it("parses valid TypeScript, TSX, JavaScript, and Python files", async () => {
    const cases = [
      {
        lang: "typescript" as const,
        code: "export function verifyJwt(token: string): boolean { return token.length > 10; }",
        expectedRoot: "program",
      },
      {
        lang: "tsx" as const,
        code: "export function Card({ title }: { title: string }) { return <section>{title}</section>; }",
        expectedRoot: "program",
      },
      {
        lang: "javascript" as const,
        code: "export function sum(a, b) { return a + b; }",
        expectedRoot: "program",
      },
      {
        lang: "python" as const,
        code: "def validate_user(user_id):\n    if not user_id:\n        return False\n    return True\n",
        expectedRoot: "module",
      },
    ];

    for (const c of cases) {
      const result = await engine.parse(c.code, c.lang);
      try {
        expect(result.rootType).toBe(c.expectedRoot);
        expect(result.childCount).toBeGreaterThan(0);
        expect(result.hasError).toBe(false);
      } finally {
        result.tree.delete();
      }
    }
  });

  it("returns partial AST tree without crashing on syntax errors", async () => {
    const brokenCases = [
      { lang: "typescript" as const, code: "export function broken(x: number { return x + ;" },
      { lang: "javascript" as const, code: "function bad( { if (true return }" },
      { lang: "python" as const, code: "def broken(x\n    if x ===\n        return" },
    ];

    for (const c of brokenCases) {
      const result = await engine.parse(c.code, c.lang);
      try {
        expect(result.rootType.length).toBeGreaterThan(0);
        expect(result.childCount).toBeGreaterThan(0);
        expect(result.hasError).toBe(true);
      } finally {
        result.tree.delete();
      }
    }
  });

  it("parses a 1,000+ line TypeScript file in under 150ms (benchmark)", async () => {
    const code = generateThousandLineTsFile();
    expect(code.split("\n").length).toBeGreaterThanOrEqual(1000);

    // Warm up grammar cache, then measure parse latency
    const warmup = await engine.parse("const a = 1;", "typescript");
    warmup.tree.delete();

    const parsed = await engine.parse(code, "typescript");
    try {
      expect(parsed.rootType).toBe("program");
      expect(parsed.hasError).toBe(false);
      expect(parsed.parseTimeMs).toBeLessThan(150);
    } finally {
      parsed.tree.delete();
    }
  });

  it("handles Web Worker INIT, PARSE, and unsupported extension messages", async () => {
    const handler = createAstWorkerHandler(WASM_DIR);
    try {
      const initRes = await handler.handle({ id: "1", type: "INIT", wasmBasePath: WASM_DIR });
      expect(initRes).toEqual({ id: "1", ok: true, type: "INIT" });

      const parseRes = await handler.handle({
        id: "2",
        type: "PARSE",
        filePath: "src/app.py",
        code: "def add(a, b):\n    return a + b\n",
      });
      expect(parseRes.ok).toBe(true);
      if (parseRes.ok && parseRes.type === "PARSE") {
        expect(parseRes.result.language).toBe("python");
        expect(parseRes.result.rootType).toBe("module");
        expect(parseRes.result.hasError).toBe(false);
      }

      const unsupportedRes = await handler.handle({
        id: "3",
        type: "PARSE",
        filePath: "notes.txt",
        code: "hello",
      });
      expect(unsupportedRes.ok).toBe(false);
    } finally {
      handler.dispose();
    }
  });
});
