import Parser from "web-tree-sitter";

export type SupportedLanguage = "tsx" | "typescript" | "javascript" | "python";

export interface AstParserInitOptions {
  /** Base URL or filesystem directory containing tree-sitter.wasm and grammar .wasm files. */
  wasmBasePath?: string;
}

export interface ParsedAstResult {
  language: SupportedLanguage;
  rootType: string;
  childCount: number;
  hasError: boolean;
  parseTimeMs: number;
  tree: Parser.Tree;
}

const GRAMMAR_FILENAMES: Record<SupportedLanguage, string> = {
  tsx: "tree-sitter-tsx.wasm",
  typescript: "tree-sitter-typescript.wasm",
  javascript: "tree-sitter-javascript.wasm",
  python: "tree-sitter-python.wasm",
};

export function detectLanguageFromPath(filePath: string): SupportedLanguage | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".tsx")) return "tsx";
  if (lower.endsWith(".ts") || lower.endsWith(".mts") || lower.endsWith(".cts")) {
    return "typescript";
  }
  if (
    lower.endsWith(".js") ||
    lower.endsWith(".jsx") ||
    lower.endsWith(".mjs") ||
    lower.endsWith(".cjs")
  ) {
    return "javascript";
  }
  if (lower.endsWith(".py")) return "python";
  return null;
}

export function getGrammarWasmFilename(language: SupportedLanguage): string {
  return GRAMMAR_FILENAMES[language];
}

function joinWasmPath(basePath: string, filename: string): string {
  const trimmed = basePath.replace(/[\\/]+$/, "");
  return `${trimmed}/${filename}`;
}

/**
 * Reusable web-tree-sitter engine with lazy WASM grammar caching.
 * Safe in both browser Web Workers (wasmBasePath: "/wasm") and Node tests.
 */
export class AstParserEngine {
  private parser: Parser | null = null;
  private initialized = false;
  private wasmBasePath = "/wasm";
  private readonly languageCache = new Map<SupportedLanguage, Parser.Language>();

  async init(options: AstParserInitOptions = {}): Promise<void> {
    if (options.wasmBasePath) {
      this.wasmBasePath = options.wasmBasePath;
    }

    if (this.initialized) return;

    const basePath = this.wasmBasePath;
    await Parser.init({
      locateFile: (scriptName: string) => joinWasmPath(basePath, scriptName),
    });

    this.parser = new Parser();
    this.initialized = true;
  }

  async loadLanguage(language: SupportedLanguage): Promise<Parser.Language> {
    await this.init();

    const cached = this.languageCache.get(language);
    if (cached) return cached;

    const grammarPath = joinWasmPath(this.wasmBasePath, getGrammarWasmFilename(language));
    const loaded = await Parser.Language.load(grammarPath);
    this.languageCache.set(language, loaded);
    return loaded;
  }

  async parse(code: string, language: SupportedLanguage): Promise<ParsedAstResult> {
    await this.init();
    if (!this.parser) {
      throw new Error("AST parser failed to initialize.");
    }

    const lang = await this.loadLanguage(language);
    this.parser.setLanguage(lang);

    const start = performance.now();
    const tree = this.parser.parse(code);
    const parseTimeMs = performance.now() - start;

    return {
      language,
      rootType: tree.rootNode.type,
      childCount: tree.rootNode.childCount,
      hasError: tree.rootNode.hasError,
      parseTimeMs,
      tree,
    };
  }

  dispose(): void {
    this.parser?.delete();
    this.parser = null;
    this.languageCache.clear();
    this.initialized = false;
  }
}
