import { REDACTED_SECRET_PLACEHOLDER, redactSecrets } from "@codedefend/ast-engine";

export interface ParsedPrUrl {
  owner: string;
  repo: string;
  prNumber: number;
}

export interface DetectedDiffFile {
  filePath: string;
  code: string;
  changedLines: number[];
}

export interface SecretPreviewItem {
  rule: string;
  label: string;
  lineNumber: number;
  maskedBefore: string;
  after: string;
}

export interface RedactionPreviewResult {
  redactedCode: string;
  count: number;
  previews: SecretPreviewItem[];
}

const RULE_LABELS: Record<string, string> = {
  github_token: "GitHub token",
  github_pat: "GitHub personal access token",
  google_api_key: "Google API key",
  openai_or_sk_key: "API key",
  aws_access_key: "AWS access key",
  slack_token: "Slack token",
  sendgrid_key: "SendGrid key",
  razorpay_key: "Razorpay key",
  jwt_token: "JWT token",
  bearer_token: "Bearer token",
  private_key_block: "Private key block",
  db_connection_string: "Database password URL",
  env_sensitive_assignment: "Environment secret",
};

/**
 * Parses a full GitHub PR URL or shorthand (`owner/repo#42`).
 */
export function parsePrUrl(raw: string): ParsedPrUrl | null {
  const input = raw.trim();
  if (!input) return null;

  const urlMatch = input.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)/i,
  );
  if (urlMatch) {
    const [, owner, repo, prStr] = urlMatch;
    const prNumber = Number(prStr);
    if (owner && repo && Number.isInteger(prNumber) && prNumber > 0) {
      return { owner, repo, prNumber };
    }
  }

  const shortMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:#|\/pull\/)(\d+)$/i);
  if (shortMatch) {
    const [, owner, repo, prStr] = shortMatch;
    const prNumber = Number(prStr);
    if (owner && repo && Number.isInteger(prNumber) && prNumber > 0) {
      return { owner, repo, prNumber };
    }
  }

  return null;
}

/**
 * Auto-detects files, new-side code, and added/modified line numbers from a unified diff.
 */
export function extractFilesFromDiff(diffText: string): DetectedDiffFile[] {
  if (!diffText.trim()) return [];

  const files: DetectedDiffFile[] = [];
  const rawLines = diffText.split(/\r?\n/);
  let currentPath: string | null = null;
  let codeLines: string[] = [];
  let changedLines: number[] = [];
  let inHunk = false;

  const flush = (): void => {
    if (currentPath && codeLines.length > 0) {
      const uniqueLines = Array.from(new Set(changedLines)).sort((a, b) => a - b);
      files.push({
        filePath: currentPath,
        code: codeLines.join("\n"),
        changedLines:
          uniqueLines.length > 0 ? uniqueLines : autoDetectChangedLines(codeLines.join("\n")),
      });
    }
    currentPath = null;
    codeLines = [];
    changedLines = [];
    inHunk = false;
  };

  for (const line of rawLines) {
    if (line.startsWith("diff --git ")) {
      flush();
      const match = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      if (match?.[2]) {
        currentPath = match[2];
      }
      continue;
    }

    if (line.startsWith("+++ b/")) {
      const nextPath = line.slice(6).trim();
      if (nextPath && nextPath !== "/dev/null") {
        currentPath = nextPath;
      }
      continue;
    }

    if (line.startsWith("@@")) {
      inHunk = true;
      continue;
    }

    if (!inHunk || !currentPath) continue;

    if (line.startsWith("+") && !line.startsWith("+++")) {
      codeLines.push(line.slice(1));
      changedLines.push(codeLines.length);
    } else if (line.startsWith(" ")) {
      codeLines.push(line.slice(1));
    }
    // Deleted lines ("-") are omitted from the new-side view.
  }

  flush();
  return files;
}

/**
 * Automatically selects meaningful lines when a user pastes raw code (no diff).
 * Users never have to type line numbers manually.
 */
export function autoDetectChangedLines(code: string, maxLines = 6): number[] {
  const lines = code.split(/\r?\n/);
  const scored: Array<{ line: number; score: number }> = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = (lines[i] ?? "").trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) continue;

    let score = 0;
    if (/(?:secret|token|password|api_?key|private)/i.test(trimmed)) score += 5;
    if (/\b(?:if|else|for|while|switch|try|catch|except|throw|raise)\b/.test(trimmed)) score += 3;
    if (/\b(?:export|async|function|def|class|return)\b/.test(trimmed)) score += 2;
    if (/(?:===|!==|&&|\|\||null|undefined|None)/.test(trimmed)) score += 1;

    if (score > 0) {
      scored.push({ line: i + 1, score });
    }
  }

  if (scored.length === 0) {
    const firstCode = lines.findIndex((l) => l.trim().length > 0);
    return firstCode >= 0 ? [firstCode + 1] : [1];
  }

  return scored
    .sort((a, b) => b.score - a.score || a.line - b.line)
    .slice(0, maxLines)
    .map((item) => item.line)
    .sort((a, b) => a - b);
}

function maskSecretValue(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-2)}`;
}

/**
 * Redacts secrets and returns safe masked previews for the UI banner.
 */
export function previewRedactedSecrets(code: string): RedactionPreviewResult {
  const result = redactSecrets(code);
  const previews: SecretPreviewItem[] = result.matches.map((match) => {
    const beforeSlice = code.slice(match.startIndex, match.endIndex);
    const lineNumber = code.slice(0, match.startIndex).split(/\r?\n/).length;
    const baseRule = match.rule.split(":")[0] ?? match.rule;
    return {
      rule: match.rule,
      label: RULE_LABELS[baseRule] ?? "Sensitive value",
      lineNumber,
      maskedBefore: maskSecretValue(beforeSlice),
      after: REDACTED_SECRET_PLACEHOLDER,
    };
  });

  return {
    redactedCode: result.redactedCode,
    count: result.redactionCount,
    previews,
  };
}
