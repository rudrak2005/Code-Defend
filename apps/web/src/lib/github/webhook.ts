import { Webhooks } from "@octokit/webhooks";

export const HANDLED_PR_ACTIONS = new Set(["opened", "synchronize"]);

export interface ParsedPullRequestWebhook {
  action: "opened" | "synchronize";
  repoFullName: string;
  prNumber: number;
  commitSha: string;
  authorGithubId: string;
  installationId: number | null;
}

/**
 * Constant-time HMAC-SHA256 verification using @octokit/webhooks.
 * Must always receive the raw request body string (never re-serialized JSON).
 */
export async function verifyGitHubSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | null,
): Promise<boolean> {
  if (!secret || !signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  try {
    const webhooks = new Webhooks({ secret });
    return await webhooks.verify(rawBody, signatureHeader);
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Extracts only PR metadata needed to queue a defense session.
 * Intentionally discards PR body, diff URLs, and any source content (DPDP zero-raw-code rule).
 */
export function parsePullRequestWebhook(payload: unknown): ParsedPullRequestWebhook | null {
  if (!isRecord(payload)) return null;

  const action = payload.action;
  if (typeof action !== "string" || !HANDLED_PR_ACTIONS.has(action)) {
    return null;
  }

  const repository = payload.repository;
  const pullRequest = payload.pull_request;
  if (!isRecord(repository) || !isRecord(pullRequest)) {
    return null;
  }

  const repoFullName = repository.full_name;
  const prNumber = pullRequest.number;
  const head = pullRequest.head;
  const user = pullRequest.user;

  if (
    typeof repoFullName !== "string" ||
    typeof prNumber !== "number" ||
    !isRecord(head) ||
    typeof head.sha !== "string" ||
    !isRecord(user) ||
    (typeof user.id !== "number" && typeof user.id !== "string")
  ) {
    return null;
  }

  const installation = payload.installation;
  const installationId =
    isRecord(installation) && typeof installation.id === "number" ? installation.id : null;

  return {
    action: action as "opened" | "synchronize",
    repoFullName,
    prNumber,
    commitSha: head.sha,
    authorGithubId: String(user.id),
    installationId,
  };
}
