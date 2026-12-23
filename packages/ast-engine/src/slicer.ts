import type Parser from "web-tree-sitter";
import { computeCognitiveComplexity } from "./complexity";
import { AST_ENGINE_MAX_TOKENS } from "./index";
import type { SupportedLanguage } from "./parser";

export interface FileDiffHunk {
  filePath: string;
  changedLines: number[];
}

export interface SliceScopeResult {
  name: string;
  filePath: string;
  nodeType: string;
  startLine: number;
  endLine: number;
  changedLines: number[];
  nwsChars: number;
  estimatedTokens: number;
  complexityScore: number;
  code: string;
  isFallback: boolean;
}

export interface SliceDiffFileInput {
  filePath: string;
  sourceCode: string;
  changedLines: number[];
  tree: Parser.Tree;
  language: SupportedLanguage;
  maxTokens?: number;
}

export interface PackedSliceOutput {
  slices: SliceScopeResult[];
  droppedSlices: SliceScopeResult[];
  totalTokens: number;
  maxTokens: number;
}

const JS_TS_ENCLOSING_TYPES = new Set([
  "function_declaration",
  "generator_function_declaration",
  "method_definition",
  "arrow_function",
  "function_expression",
  "class_declaration",
]);

const PYTHON_ENCLOSING_TYPES = new Set(["function_definition", "class_definition"]);

const FALLBACK_CONTEXT_LINES = 20;

/**
 * Parses a unified diff string and returns 1-based new-file line numbers touched per file.
 */
export function parseUnifiedDiffHunks(unifiedDiff: string): FileDiffHunk[] {
  const results = new Map<string, Set<number>>();
  let currentFile: string | null = null;
  let newLineCursor = 0;
  let inHunk = false;

  for (const rawLine of unifiedDiff.split(/\r?\n/)) {
    if (rawLine.startsWith("diff --git ")) {
      const match = /^diff --git a\/.+? b\/(.+)$/.exec(rawLine);
      currentFile = match?.[1] ?? null;
      inHunk = false;
      continue;
    }

    if (rawLine.startsWith("+++ b/")) {
      currentFile = rawLine.slice("+++ b/".length).trim();
      continue;
    }

    const hunkHeader = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(rawLine);
    if (hunkHeader && currentFile) {
      const start = Number(hunkHeader[1]);
      const count = hunkHeader[2] !== undefined ? Number(hunkHeader[2]) : 1;
      newLineCursor = start;
      inHunk = true;

      if (count === 0) {
        let set = results.get(currentFile);
        if (!set) {
          set = new Set<number>();
          results.set(currentFile, set);
        }
        set.add(Math.max(1, start));
      }
      continue;
    }

    if (!inHunk || !currentFile) continue;

    if (rawLine.startsWith("+") && !rawLine.startsWith("+++")) {
      let set = results.get(currentFile);
      if (!set) {
        set = new Set<number>();
        results.set(currentFile, set);
      }
      set.add(Math.max(1, newLineCursor));
      newLineCursor++;
    } else if (rawLine.startsWith("-") && !rawLine.startsWith("---")) {
      let set = results.get(currentFile);
      if (!set) {
        set = new Set<number>();
        results.set(currentFile, set);
      }
      set.add(Math.max(1, newLineCursor));
    } else if (rawLine.startsWith(" ") || rawLine === "") {
      newLineCursor++;
    }
  }

  return Array.from(results.entries()).map(([filePath, lines]) => ({
    filePath,
    changedLines: Array.from(lines).sort((a, b) => a - b),
  }));
}

/**
 * Builds a Uint32Array prefix-sum of non-whitespace characters for O(1) range size queries.
 */
export function buildNwsPrefixSum(source: string): Uint32Array {
  const prefix = new Uint32Array(source.length + 1);
  let count = 0;

  for (let i = 0; i < source.length; i++) {
    const ch = source.charCodeAt(i);
    const isWs =
      ch === 32 || // space
      ch === 9 || // \t
      ch === 10 || // \n
      ch === 13 || // \r
      ch === 11 || // \v
      ch === 12 || // \f
      ch === 160; // nbsp
    if (!isWs) {
      count++;
    }
    prefix[i + 1] = count;
  }

  return prefix;
}

/**
 * O(1) lookup of non-whitespace characters in [startIndex, endIndex).
 */
export function lookupNwsCount(prefix: Uint32Array, startIndex: number, endIndex: number): number {
  const clampedStart = Math.max(0, Math.min(startIndex, prefix.length - 1));
  const clampedEnd = Math.max(clampedStart, Math.min(endIndex, prefix.length - 1));
  return (prefix[clampedEnd] ?? 0) - (prefix[clampedStart] ?? 0);
}

/**
 * Conservative token estimate from non-whitespace characters (~3 NWS chars/token).
 */
export function estimateTokensFromNws(nwsChars: number): number {
  if (nwsChars <= 0) return 0;
  return Math.max(1, Math.ceil(nwsChars / 3));
}

function getEnclosingTypes(language: SupportedLanguage): Set<string> {
  return language === "python" ? PYTHON_ENCLOSING_TYPES : JS_TS_ENCLOSING_TYPES;
}

function computeLineOffsets(source: string): number[] {
  const offsets: number[] = [0];
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

function firstNonWhitespaceColumn(lineText: string): number {
  for (let i = 0; i < lineText.length; i++) {
    const ch = lineText.charCodeAt(i);
    if (ch !== 32 && ch !== 9 && ch !== 13) {
      return i;
    }
  }
  return 0;
}

/**
 * Explicit Depth-First Search (DFS) to locate the deepest AST node covering target byte offset.
 */
function dfsFindNodeAtIndex(root: Parser.SyntaxNode, targetIndex: number): Parser.SyntaxNode {
  let current = root;
  let descended = true;

  while (descended) {
    descended = false;
    for (const child of current.children) {
      if (targetIndex >= child.startIndex && targetIndex <= child.endIndex) {
        current = child;
        descended = true;
        break;
      }
    }
  }

  return current;
}

function extractScopeName(node: Parser.SyntaxNode): string {
  const nameField = node.childForFieldName("name");
  if (nameField?.text) return nameField.text;

  if (node.parent?.type === "variable_declarator") {
    const varName = node.parent.childForFieldName("name");
    if (varName?.text) return varName.text;
  }

  if (node.parent?.type === "pair") {
    const keyNode = node.parent.childForFieldName("key");
    if (keyNode?.text) return keyNode.text;
  }

  return `anonymous@${node.startPosition.row + 1}`;
}

function expandScopeSpanNode(node: Parser.SyntaxNode): Parser.SyntaxNode {
  if (
    (node.type === "arrow_function" || node.type === "function_expression") &&
    node.parent?.type === "variable_declarator"
  ) {
    const lexicalParent = node.parent.parent;
    if (
      lexicalParent &&
      (lexicalParent.type === "lexical_declaration" ||
        lexicalParent.type === "variable_declaration")
    ) {
      const declarators = lexicalParent.namedChildren.filter(
        (c) => c.type === "variable_declarator",
      );
      if (declarators.length === 1) {
        return lexicalParent;
      }
    }
    return node.parent;
  }
  return node;
}

function findSmallestEnclosingScope(
  startNode: Parser.SyntaxNode,
  language: SupportedLanguage,
): Parser.SyntaxNode | null {
  const scopeTypes = getEnclosingTypes(language);
  let cursor: Parser.SyntaxNode | null = startNode;

  while (cursor) {
    if (scopeTypes.has(cursor.type)) {
      if (cursor.type === "arrow_function") {
        const body = cursor.childForFieldName("body");
        // Skip concise expression callbacks (e.g. `.map(x => x + 1)`) in favor of enclosing fn.
        if (body && body.type !== "statement_block") {
          cursor = cursor.parent;
          continue;
        }
      }
      return cursor;
    }
    cursor = cursor.parent;
  }

  return null;
}

function truncateToTokenBudget(code: string, changedLineOffset: number, maxTokens: number): string {
  const lines = code.split(/\r?\n/);
  const maxNws = maxTokens * 3;
  const center = Math.max(0, Math.min(changedLineOffset, lines.length - 1));

  let start = center;
  let end = center;
  let currentNws = (lines[center] ?? "").replace(/\s+/g, "").length;

  while (start > 0 || end < lines.length - 1) {
    let added = false;
    if (start > 0) {
      const nextNws = (lines[start - 1] ?? "").replace(/\s+/g, "").length;
      if (currentNws + nextNws <= maxNws) {
        start--;
        currentNws += nextNws;
        added = true;
      }
    }
    if (end < lines.length - 1) {
      const nextNws = (lines[end + 1] ?? "").replace(/\s+/g, "").length;
      if (currentNws + nextNws <= maxNws) {
        end++;
        currentNws += nextNws;
        added = true;
      }
    }
    if (!added) break;
  }

  const sliced = lines.slice(start, end + 1);
  if (start > 0) sliced.unshift("// ... [truncated before] ...");
  if (end < lines.length - 1) sliced.push("// ... [truncated after] ...");
  return sliced.join("\n");
}

/**
 * Maps changed lines to deduplicated smallest enclosing functions/classes (or +-20 line fallback)
 * and packs them within maxTokens using O(1) NWS prefix-sum lookups.
 */
export function sliceDiffScopes(input: SliceDiffFileInput): PackedSliceOutput {
  const maxTokens = input.maxTokens ?? AST_ENGINE_MAX_TOKENS;
  const lines = input.sourceCode.split(/\r?\n/);
  const totalLines = lines.length;
  const lineOffsets = computeLineOffsets(input.sourceCode);
  const nwsPrefix = buildNwsPrefixSum(input.sourceCode);

  const scopeMap = new Map<
    string,
    {
      name: string;
      nodeType: string;
      enclosingNode: Parser.SyntaxNode;
      startLine: number;
      endLine: number;
      startIndex: number;
      endIndex: number;
      changedLines: Set<number>;
    }
  >();

  const fallbackLines: number[] = [];

  for (const rawLine of input.changedLines) {
    const lineNum = Math.max(1, Math.min(rawLine, totalLines));
    const row = lineNum - 1;
    const lineText = lines[row] ?? "";
    const col = firstNonWhitespaceColumn(lineText);
    const targetIndex = (lineOffsets[row] ?? 0) + col;

    const dfsNode = dfsFindNodeAtIndex(input.tree.rootNode, targetIndex);
    const posNode = input.tree.rootNode.descendantForPosition({ row, column: col });

    const enclosing =
      findSmallestEnclosingScope(posNode, input.language) ??
      findSmallestEnclosingScope(dfsNode, input.language);

    if (!enclosing) {
      fallbackLines.push(lineNum);
      continue;
    }

    const spanNode = expandScopeSpanNode(enclosing);
    const key = `${spanNode.startIndex}:${spanNode.endIndex}`;
    const existing = scopeMap.get(key);
    if (existing) {
      existing.changedLines.add(lineNum);
      continue;
    }

    scopeMap.set(key, {
      name: extractScopeName(enclosing),
      nodeType: enclosing.type,
      enclosingNode: enclosing,
      startLine: spanNode.startPosition.row + 1,
      endLine: spanNode.endPosition.row + 1,
      startIndex: spanNode.startIndex,
      endIndex: spanNode.endIndex,
      changedLines: new Set([lineNum]),
    });
  }

  const candidateSlices: SliceScopeResult[] = [];

  for (const entry of scopeMap.values()) {
    const code = input.sourceCode.slice(entry.startIndex, entry.endIndex);
    const nwsChars = lookupNwsCount(nwsPrefix, entry.startIndex, entry.endIndex);
    const estimatedTokens = estimateTokensFromNws(nwsChars);
    const complexity = computeCognitiveComplexity(entry.enclosingNode, {
      functionName: entry.name,
      language: input.language,
      sourceText: code,
    });
    candidateSlices.push({
      name: entry.name,
      filePath: input.filePath,
      nodeType: entry.nodeType,
      startLine: entry.startLine,
      endLine: entry.endLine,
      changedLines: Array.from(entry.changedLines).sort((a, b) => a - b),
      nwsChars,
      estimatedTokens,
      complexityScore: complexity.totalScore,
      code,
      isFallback: false,
    });
  }

  // Merge overlapping +-20-line fallback windows for top-level script changes.
  if (fallbackLines.length > 0) {
    const sorted = [...new Set(fallbackLines)].sort((a, b) => a - b);
    const windows: Array<{ startLine: number; endLine: number; changedLines: number[] }> = [];

    for (const lineNum of sorted) {
      const winStart = Math.max(1, lineNum - FALLBACK_CONTEXT_LINES);
      const winEnd = Math.min(totalLines, lineNum + FALLBACK_CONTEXT_LINES);
      const prev = windows[windows.length - 1];
      if (prev && winStart <= prev.endLine + 1) {
        prev.endLine = Math.max(prev.endLine, winEnd);
        prev.changedLines.push(lineNum);
      } else {
        windows.push({ startLine: winStart, endLine: winEnd, changedLines: [lineNum] });
      }
    }

    for (const win of windows) {
      const startIndex = lineOffsets[win.startLine - 1] ?? 0;
      const endIndex =
        win.endLine < totalLines
          ? (lineOffsets[win.endLine] ?? input.sourceCode.length)
          : input.sourceCode.length;
      const nwsChars = lookupNwsCount(nwsPrefix, startIndex, endIndex);
      candidateSlices.push({
        name: `top-level@L${win.startLine}-${win.endLine}`,
        filePath: input.filePath,
        nodeType: "top_level_fallback",
        startLine: win.startLine,
        endLine: win.endLine,
        changedLines: win.changedLines,
        nwsChars,
        estimatedTokens: estimateTokensFromNws(nwsChars),
        complexityScore: 0,
        code: input.sourceCode.slice(startIndex, endIndex).trimEnd(),
        isFallback: true,
      });
    }
  }

  // Rank highest cognitive-complexity / security-risk functions first before token packing.
  candidateSlices.sort((a, b) => {
    if (b.complexityScore !== a.complexityScore) return b.complexityScore - a.complexityScore;
    return b.nwsChars - a.nwsChars;
  });

  return packSlicesToBudget(candidateSlices, maxTokens);
}

/**
 * Packs slices greedily within maxTokens. If the first slice itself exceeds maxTokens,
 * trims it around its modified lines so the packed output strictly respects <= maxTokens.
 */
export function packSlicesToBudget(
  slices: SliceScopeResult[],
  maxTokens = AST_ENGINE_MAX_TOKENS,
): PackedSliceOutput {
  const packed: SliceScopeResult[] = [];
  const dropped: SliceScopeResult[] = [];
  let totalTokens = 0;

  for (const slice of slices) {
    if (totalTokens + slice.estimatedTokens <= maxTokens) {
      packed.push(slice);
      totalTokens += slice.estimatedTokens;
      continue;
    }

    if (packed.length === 0 && slice.estimatedTokens > maxTokens) {
      const firstChanged = slice.changedLines[0] ?? slice.startLine;
      const truncatedCode = truncateToTokenBudget(
        slice.code,
        firstChanged - slice.startLine,
        maxTokens - 10,
      );
      const nwsChars = truncatedCode.replace(/\s+/g, "").length;
      const estimatedTokens = Math.min(maxTokens, estimateTokensFromNws(nwsChars));
      packed.push({
        ...slice,
        code: truncatedCode,
        nwsChars,
        estimatedTokens,
      });
      totalTokens += estimatedTokens;
      continue;
    }

    dropped.push(slice);
  }

  return {
    slices: packed,
    droppedSlices: dropped,
    totalTokens,
    maxTokens,
  };
}
