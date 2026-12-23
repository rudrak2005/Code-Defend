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
  computeCognitiveComplexity,
  detectSecurityKeywords,
  rankSlicesByRisk,
  SECURITY_KEYWORDS,
  SECURITY_WEIGHT_BONUS,
  type ComplexityBreakdown,
  type RankedSliceResult,
} from "./complexity";

export {
  AstParserEngine,
  detectLanguageFromPath,
  getGrammarWasmFilename,
  type AstParserInitOptions,
  type ParsedAstResult,
  type SupportedLanguage,
} from "./parser";

export {
  computeShannonEntropy,
  MIN_ENTROPY_LENGTH,
  REDACTED_SECRET_PLACEHOLDER,
  redactSecrets,
  SHANNON_ENTROPY_THRESHOLD,
  type RedactionMatch,
  type RedactionResult,
} from "./redactor";

export {
  buildNwsPrefixSum,
  estimateTokensFromNws,
  lookupNwsCount,
  packSlicesToBudget,
  parseUnifiedDiffHunks,
  sliceDiffScopes,
  type FileDiffHunk,
  type PackedSliceOutput,
  type SliceDiffFileInput,
  type SliceScopeResult,
} from "./slicer";

export {
  createAstWorkerHandler,
  type AstWorkerMessageHandler,
  type AstWorkerParseSummary,
  type AstWorkerRequest,
  type AstWorkerResponse,
} from "./worker";
