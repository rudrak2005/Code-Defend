import type Parser from "web-tree-sitter";

export const REDACTED_SECRET_PLACEHOLDER = "[REDACTED_SECRET]";
export const MIN_ENTROPY_LENGTH = 16;
export const SHANNON_ENTROPY_THRESHOLD = 4.2;

export interface RedactionMatch {
  stage: "regex" | "entropy";
  rule: string;
  startIndex: number;
  endIndex: number;
}

export interface RedactionResult {
  redactedCode: string;
  redactionCount: number;
  matches: RedactionMatch[];
}

const SENSITIVE_VAR_PATTERN =
  /(?:key|secret|token|password|passwd|pwd|credential|auth|hmac|signing|api_?key|private)/i;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_PATTERN = /^https?:\/\/[^\s@]+$/i;

interface RegexSecretRule {
  name: string;
  pattern: RegExp;
  /** Optional capture group index (1-based) to redact instead of the whole match. */
  groupIndex?: number;
}

const STAGE1_REGEX_RULES: RegexSecretRule[] = [
  {
    name: "private_key_block",
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  {
    name: "github_token",
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  },
  {
    name: "github_pat",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
  },
  {
    name: "google_api_key",
    pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  },
  {
    name: "openai_or_sk_key",
    pattern: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    name: "aws_access_key",
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    name: "slack_token",
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  },
  {
    name: "sendgrid_key",
    pattern: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    name: "razorpay_key",
    pattern: /\brzp_(?:live|test)_[A-Za-z0-9]{14,}\b/g,
  },
  {
    name: "jwt_token",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    name: "bearer_token",
    pattern: /\bBearer\s+([A-Za-z0-9._~+/=-]{20,})\b/gi,
    groupIndex: 1,
  },
  {
    name: "db_connection_string",
    pattern:
      /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^:\s'"`]+:[^@\s'"`]+@[^\s'"`]+/gi,
  },
  {
    name: "env_sensitive_assignment",
    pattern:
      /^(?:export\s+)?[A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|PRIVATE_KEY|PASSWORD|PASSWD)[A-Z0-9_]*\s*=\s*['"]?([^\s'"#]{12,})['"]?/gm,
    groupIndex: 1,
  },
];

/**
 * Computes Shannon entropy H(X) = -sum(p_i * log2(p_i)) in bits per character.
 */
export function computeShannonEntropy(value: string): number {
  if (value.length === 0) return 0;

  const counts = new Map<string, number>();
  for (let i = 0; i < value.length; i++) {
    const ch = value[i] ?? "";
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }

  let entropy = 0;
  const len = value.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function unquoteStringLiteral(raw: string): {
  content: string;
  contentStartOffset: number;
  contentEndOffset: number;
} {
  if (
    raw.length >= 2 &&
    ((raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'")) ||
      (raw.startsWith("`") && raw.endsWith("`")))
  ) {
    return {
      content: raw.slice(1, -1),
      contentStartOffset: 1,
      contentEndOffset: raw.length - 1,
    };
  }
  return { content: raw, contentStartOffset: 0, contentEndOffset: raw.length };
}

function findEnclosingVarName(node: Parser.SyntaxNode): string | null {
  let cursor: Parser.SyntaxNode | null = node.parent;
  let hops = 0;

  while (cursor && hops < 3) {
    if (cursor.type === "variable_declarator") {
      return cursor.childForFieldName("name")?.text ?? null;
    }
    if (cursor.type === "pair") {
      return cursor.childForFieldName("key")?.text ?? null;
    }
    if (cursor.type === "assignment_expression" || cursor.type === "assignment") {
      return cursor.childForFieldName("left")?.text ?? null;
    }
    cursor = cursor.parent;
    hops++;
  }

  return null;
}

function shouldRedactByEntropy(varName: string | null, content: string): boolean {
  if (!varName || !SENSITIVE_VAR_PATTERN.test(varName)) return false;
  if (content.length < MIN_ENTROPY_LENGTH) return false;
  if (content.includes(REDACTED_SECRET_PLACEHOLDER)) return false;
  if (UUID_PATTERN.test(content)) return false;
  if (URL_PATTERN.test(content)) return false;
  return computeShannonEntropy(content) > SHANNON_ENTROPY_THRESHOLD;
}

function collectAstEntropyMatches(tree: Parser.Tree): RedactionMatch[] {
  const matches: RedactionMatch[] = [];
  const stringTypes = new Set(["string", "string_fragment", "template_string"]);

  function walk(node: Parser.SyntaxNode): void {
    if (node.type === "string" || node.type === "template_string") {
      const varName = findEnclosingVarName(node);
      const { content, contentStartOffset, contentEndOffset } = unquoteStringLiteral(node.text);
      if (shouldRedactByEntropy(varName, content)) {
        matches.push({
          stage: "entropy",
          rule: `shannon_entropy:${varName}`,
          startIndex: node.startIndex + contentStartOffset,
          endIndex: node.startIndex + contentEndOffset,
        });
      }
      return;
    }

    if (stringTypes.has(node.type)) return;

    for (const child of node.children) {
      walk(child);
    }
  }

  walk(tree.rootNode);
  return matches;
}

function collectFallbackEntropyMatches(code: string): RedactionMatch[] {
  const matches: RedactionMatch[] = [];
  const assignPattern = /\b([A-Za-z_][A-Za-z0-9_]*)\s*[:=]\s*(['"`])([^'"`\r\n]{16,})\2/g;

  let m: RegExpExecArray | null;
  while ((m = assignPattern.exec(code)) !== null) {
    const varName = m[1] ?? "";
    const content = m[3] ?? "";
    if (!shouldRedactByEntropy(varName, content)) continue;

    const fullMatch = m[0];
    const relOffset = fullMatch.indexOf(content);
    if (relOffset === -1) continue;

    matches.push({
      stage: "entropy",
      rule: `shannon_entropy:${varName}`,
      startIndex: m.index + relOffset,
      endIndex: m.index + relOffset + content.length,
    });
  }

  return matches;
}

function mergeAndApplyRedactions(code: string, rawMatches: RedactionMatch[]): RedactionResult {
  if (rawMatches.length === 0) {
    return { redactedCode: code, redactionCount: 0, matches: [] };
  }

  // Sort by startIndex asc, then endIndex desc so enclosing matches win overlaps.
  const sorted = [...rawMatches].sort((a, b) => {
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    return b.endIndex - a.endIndex;
  });

  const nonOverlapping: RedactionMatch[] = [];
  let cursor = -1;
  for (const match of sorted) {
    if (match.startIndex < cursor) continue;
    nonOverlapping.push(match);
    cursor = match.endIndex;
  }

  let output = "";
  let prevEnd = 0;
  for (const match of nonOverlapping) {
    output += code.slice(prevEnd, match.startIndex);
    output += REDACTED_SECRET_PLACEHOLDER;
    prevEnd = match.endIndex;
  }
  output += code.slice(prevEnd);

  return {
    redactedCode: output,
    redactionCount: nonOverlapping.length,
    matches: nonOverlapping,
  };
}

/**
 * Two-stage client-side secret & PII redactor:
 *   Stage 1: High-confidence regex signatures (GitHub, Google, OpenAI, AWS, JWT, PEM, DB URLs, .env).
 *   Stage 2: AST-aware (or assignment-regex fallback) Shannon entropy H(X) > 4.2 on sensitive vars.
 */
export function redactSecrets(code: string, tree?: Parser.Tree): RedactionResult {
  const stage1Matches: RedactionMatch[] = [];

  for (const rule of STAGE1_REGEX_RULES) {
    rule.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.pattern.exec(code)) !== null) {
      if (rule.groupIndex !== undefined) {
        const groupVal = m[rule.groupIndex];
        if (!groupVal) continue;
        const offsetInMatch = m[0].indexOf(groupVal);
        if (offsetInMatch === -1) continue;
        stage1Matches.push({
          stage: "regex",
          rule: rule.name,
          startIndex: m.index + offsetInMatch,
          endIndex: m.index + offsetInMatch + groupVal.length,
        });
      } else {
        stage1Matches.push({
          stage: "regex",
          rule: rule.name,
          startIndex: m.index,
          endIndex: m.index + m[0].length,
        });
      }
    }
  }

  const stage2Matches = tree ? collectAstEntropyMatches(tree) : collectFallbackEntropyMatches(code);
  return mergeAndApplyRedactions(code, [...stage1Matches, ...stage2Matches]);
}
