export const AST_ENGINE_MAX_TOKENS = 1500;

export interface SlicedFunction {
  name: string;
  filePath: string;
  startLine: number;
  endLine: number;
  complexityScore: number;
  code: string;
}

export function getAstEngineInfo(): { name: string; maxTokens: number } {
  return {
    name: "@codedefend/ast-engine",
    maxTokens: AST_ENGINE_MAX_TOKENS,
  };
}

export {
  AstParserEngine,
  detectLanguageFromPath,
  getGrammarWasmFilename,
  type AstParserInitOptions,
  type ParsedAstResult,
  type SupportedLanguage,
} from "./parser";

export {
  createAstWorkerHandler,
  type AstWorkerMessageHandler,
  type AstWorkerParseSummary,
  type AstWorkerRequest,
  type AstWorkerResponse,
} from "./worker";
