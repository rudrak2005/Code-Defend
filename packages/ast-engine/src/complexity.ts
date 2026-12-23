import type Parser from "web-tree-sitter";
import type { SupportedLanguage } from "./parser";
import type { SliceScopeResult } from "./slicer";

export const SECURITY_WEIGHT_BONUS = 3;

export const SECURITY_KEYWORDS = [
  "auth",
  "jwt",
  "sql",
  "query",
  "session",
  "middleware",
  "crypto",
  "token",
  "password",
  "secret",
  "hmac",
  "cookie",
  "csrf",
  "oauth",
] as const;

const SECURITY_KEYWORD_PATTERN = new RegExp(`\\b(?:${SECURITY_KEYWORDS.join("|")})\\b`, "gi");

const JS_TS_STRUCTURAL_NODES = new Set([
  "if_statement",
  "for_statement",
  "for_in_statement",
  "while_statement",
  "do_statement",
  "catch_clause",
  "switch_statement",
  "conditional_expression",
  "ternary_expression",
]);

const PYTHON_STRUCTURAL_NODES = new Set([
  "if_statement",
  "for_statement",
  "while_statement",
  "except_clause",
  "conditional_expression",
  "match_statement",
]);

const NESTED_FUNCTION_NODES = new Set([
  "arrow_function",
  "function_expression",
  "function_declaration",
  "function_definition",
]);

const JS_LOGICAL_OPS = new Set(["&&", "||", "??"]);
const PYTHON_LOGICAL_OPS = new Set(["and", "or"]);

export interface ComplexityBreakdown {
  cognitiveComplexity: number;
  securityWeight: number;
  securityHits: string[];
  totalScore: number;
}

export interface RankedSliceResult extends SliceScopeResult {
  cognitiveComplexity: number;
  securityWeight: number;
  securityHits: string[];
  rank: number;
}

export function detectSecurityKeywords(text: string): string[] {
  // Split camelCase and snake_case so `authMiddleware`, `verifyJwt`, and `jwt_` match cleanly
  // without false-matching unrelated words like `author`.
  const normalized = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  const hits = new Set<string>();
  const matches = normalized.match(SECURITY_KEYWORD_PATTERN);
  if (matches) {
    for (const m of matches) {
      hits.add(m.toLowerCase());
    }
  }
  return Array.from(hits).sort();
}

function getLogicalOperator(node: Parser.SyntaxNode, language: SupportedLanguage): string | null {
  if (language === "python") {
    if (node.type !== "boolean_operator") return null;
    const op = node.childForFieldName("operator");
    return op && PYTHON_LOGICAL_OPS.has(op.text) ? op.text : null;
  }

  if (node.type !== "binary_expression") return null;
  const op = node.childForFieldName("operator");
  return op && JS_LOGICAL_OPS.has(op.text) ? op.text : null;
}

function isDirectRecursiveCall(
  node: Parser.SyntaxNode,
  functionName: string | undefined,
  language: SupportedLanguage,
): boolean {
  if (!functionName || functionName.startsWith("anonymous@")) return false;
  const callNodeType = language === "python" ? "call" : "call_expression";
  if (node.type !== callNodeType) return false;
  const callee = node.childForFieldName("function");
  return callee?.type === "identifier" && callee.text === functionName;
}

/**
 * Computes SonarSource-inspired Cognitive Complexity + security risk weight (+3 if any
 * security keyword is touched). Pure getters/types/boilerplate score 0.
 *
 * Nesting depth is passed by value recursively so nested callbacks inside `.map()`/`.filter()`
 * strictly increment on entry and automatically restore on exit.
 */
export function computeCognitiveComplexity(
  rootNode: Parser.SyntaxNode,
  options: {
    functionName?: string;
    language: SupportedLanguage;
    sourceText?: string;
  },
): ComplexityBreakdown {
  const { functionName, language } = options;
  const structuralNodes = language === "python" ? PYTHON_STRUCTURAL_NODES : JS_TS_STRUCTURAL_NODES;

  let cognitiveComplexity = 0;

  function walk(
    node: Parser.SyntaxNode,
    nestingDepth: number,
    activeLogicalOp: string | null,
    insideFunction: boolean,
  ): void {
    // 1. Direct recursion (+1, no nesting penalty per SonarSource spec)
    if (insideFunction && isDirectRecursiveCall(node, functionName, language)) {
      cognitiveComplexity += 1;
    }

    // 2. Logical operator sequences: +1 when operator sequence starts or changes
    const logicalOp = getLogicalOperator(node, language);
    if (logicalOp !== null) {
      if (logicalOp !== activeLogicalOp) {
        cognitiveComplexity += 1;
      }
      for (const child of node.children) {
        walk(child, nestingDepth, logicalOp, insideFunction);
      }
      return;
    }

    // 3. Nested callback / inner function increases nesting ONLY when already inside a function
    if (NESTED_FUNCTION_NODES.has(node.type)) {
      const nextDepth = insideFunction ? nestingDepth + 1 : nestingDepth;
      for (const child of node.children) {
        walk(child, nextDepth, null, true);
      }
      return;
    }

    // 4. `else` / `else if` / `elif` handling
    if (node.type === "else_clause" || node.type === "elif_clause") {
      if (language !== "python" && node.type === "else_clause") {
        const consequence = node.namedChildren[0];
        if (consequence?.type === "if_statement") {
          // `else if`: +1 hybrid increment, no extra nesting penalty
          cognitiveComplexity += 1;
          for (const child of consequence.children) {
            if (child.type === "else_clause") {
              walk(child, nestingDepth, null, insideFunction);
            } else {
              walk(child, nestingDepth + 1, null, insideFunction);
            }
          }
          return;
        }
      }
      cognitiveComplexity += 1;
      for (const child of node.children) {
        walk(child, nestingDepth + 1, null, insideFunction);
      }
      return;
    }

    // 5. Structural control-flow statements: +1 + nestingDepth, then recurse at nestingDepth + 1
    if (structuralNodes.has(node.type)) {
      cognitiveComplexity += 1 + nestingDepth;
      for (const child of node.children) {
        if (child.type === "else_clause" || child.type === "elif_clause") {
          walk(child, nestingDepth, null, insideFunction);
        } else {
          walk(child, nestingDepth + 1, null, insideFunction);
        }
      }
      return;
    }

    for (const child of node.children) {
      walk(child, nestingDepth, null, insideFunction);
    }
  }

  const rootIsContainer = rootNode.type === "program" || rootNode.type === "module";
  walk(rootNode, 0, null, !rootIsContainer);

  const textForSecurity = options.sourceText ?? rootNode.text;
  const securityHits = detectSecurityKeywords(textForSecurity);
  const securityWeight = securityHits.length > 0 ? SECURITY_WEIGHT_BONUS : 0;

  return {
    cognitiveComplexity,
    securityWeight,
    securityHits,
    totalScore: cognitiveComplexity + securityWeight,
  };
}

/**
 * Ranks extracted slices descending by total risk score (complexity + security weight),
 * breaking ties by cognitive complexity and then NWS code size.
 */
export function rankSlicesByRisk(
  slices: SliceScopeResult[],
  topK = 2,
): { ranked: RankedSliceResult[]; topSlices: RankedSliceResult[] } {
  const enriched: RankedSliceResult[] = slices.map((slice) => {
    const hits = detectSecurityKeywords(`${slice.name} ${slice.code}`);
    const securityWeight = hits.length > 0 ? SECURITY_WEIGHT_BONUS : 0;
    const cognitiveComplexity = Math.max(0, slice.complexityScore - securityWeight);
    return {
      ...slice,
      cognitiveComplexity,
      securityWeight,
      securityHits: hits,
      rank: 0,
    };
  });

  enriched.sort((a, b) => {
    if (b.complexityScore !== a.complexityScore) return b.complexityScore - a.complexityScore;
    if (b.cognitiveComplexity !== a.cognitiveComplexity) {
      return b.cognitiveComplexity - a.cognitiveComplexity;
    }
    return b.nwsChars - a.nwsChars;
  });

  enriched.forEach((item, index) => {
    item.rank = index + 1;
  });

  return {
    ranked: enriched,
    topSlices: enriched.slice(0, Math.max(0, topK)),
  };
}
