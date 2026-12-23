import { AstParserEngine, detectLanguageFromPath, type SupportedLanguage } from "./parser";
import { redactSecrets, type RedactionResult } from "./redactor";
import { sliceDiffScopes, type PackedSliceOutput } from "./slicer";

export type AstWorkerRequest =
  | { id: string; type: "INIT"; wasmBasePath?: string }
  | { id: string; type: "PARSE"; filePath: string; code: string }
  | { id: string; type: "REDACT"; filePath: string; code: string }
  | {
      id: string;
      type: "SLICE";
      filePath: string;
      code: string;
      changedLines: number[];
      maxTokens?: number;
    };

export interface AstWorkerParseSummary {
  language: SupportedLanguage;
  rootType: string;
  childCount: number;
  hasError: boolean;
  parseTimeMs: number;
}

export type AstWorkerResponse =
  | { id: string; ok: true; type: "INIT" }
  | { id: string; ok: true; type: "PARSE"; result: AstWorkerParseSummary }
  | { id: string; ok: true; type: "REDACT"; result: RedactionResult }
  | { id: string; ok: true; type: "SLICE"; result: PackedSliceOutput }
  | { id: string; ok: false; error: string };

export interface AstWorkerMessageHandler {
  handle: (request: AstWorkerRequest) => Promise<AstWorkerResponse>;
  dispose: () => void;
}

/**
 * Pure request handler used inside the browser Web Worker (and directly testable in Node).
 */
export function createAstWorkerHandler(defaultWasmBasePath = "/wasm"): AstWorkerMessageHandler {
  const engine = new AstParserEngine();

  return {
    async handle(request: AstWorkerRequest): Promise<AstWorkerResponse> {
      try {
        if (request.type === "INIT") {
          await engine.init({ wasmBasePath: request.wasmBasePath ?? defaultWasmBasePath });
          return { id: request.id, ok: true, type: "INIT" };
        }

        const language = detectLanguageFromPath(request.filePath);
        if (!language) {
          return {
            id: request.id,
            ok: false,
            error: `Unsupported file extension for AST parsing: ${request.filePath}`,
          };
        }

        await engine.init({ wasmBasePath: defaultWasmBasePath });
        const parsed = await engine.parse(request.code, language);

        try {
          if (request.type === "PARSE") {
            const summary: AstWorkerParseSummary = {
              language: parsed.language,
              rootType: parsed.rootType,
              childCount: parsed.childCount,
              hasError: parsed.hasError,
              parseTimeMs: parsed.parseTimeMs,
            };
            return { id: request.id, ok: true, type: "PARSE", result: summary };
          }

          if (request.type === "REDACT") {
            const result = redactSecrets(request.code, parsed.tree);
            return { id: request.id, ok: true, type: "REDACT", result };
          }

          const sliced = sliceDiffScopes({
            filePath: request.filePath,
            sourceCode: request.code,
            changedLines: request.changedLines,
            tree: parsed.tree,
            language: parsed.language,
            maxTokens: request.maxTokens,
          });
          return { id: request.id, ok: true, type: "SLICE", result: sliced };
        } finally {
          // Free WASM tree memory immediately after extracting summary/slices to avoid worker leaks.
          parsed.tree.delete();
        }
      } catch (error) {
        return {
          id: request.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    dispose() {
      engine.dispose();
    },
  };
}
