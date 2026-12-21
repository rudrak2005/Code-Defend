import { describe, expect, it } from "vitest";
import { AST_ENGINE_MAX_TOKENS, getAstEngineInfo } from "./index";

describe("@codedefend/ast-engine", () => {
  it("exports package metadata with 1500 token budget", () => {
    const info = getAstEngineInfo();
    expect(info.name).toBe("@codedefend/ast-engine");
    expect(info.maxTokens).toBe(AST_ENGINE_MAX_TOKENS);
    expect(info.maxTokens).toBe(1500);
  });
});
