import { App } from "@octokit/app";

export const CHECK_RUN_NAME = "CodeDefend: Ready for 60s Defense";

export interface BuildCheckRunInput {
  repoFullName: string;
  prNumber: number;
  headSha: string;
  sessionId: string | null;
  appUrl: string;
  requireCheckRun?: boolean;
}

export interface CheckRunRequestPayload {
  owner: string;
  repo: string;
  name: string;
  head_sha: string;
  details_url: string;
  status: "completed" | "in_progress";
  conclusion?: "neutral" | "success" | "failure";
  output: {
    title: string;
    summary: string;
  };
}

export interface CreatedCheckRun {
  checkRunId: number;
  htmlUrl: string | null;
  status: CheckRunRequestPayload["status"];
  conclusion: "neutral" | "success" | "failure" | null;
}

export function normalizePrivateKey(rawKey: string): string {
  let trimmed = rawKey.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1);
  }
  return trimmed.replace(/\\n/g, "\n");
}

export function buildDefenseUrl(input: {
  appUrl: string;
  sessionId: string | null;
  repoFullName: string;
  prNumber: number;
}): string {
  const baseUrl = input.appUrl.replace(/\/+$/, "");
  if (input.sessionId) {
    return `${baseUrl}/defend/${encodeURIComponent(input.sessionId)}`;
  }
  const params = new URLSearchParams({
    repo: input.repoFullName,
    pr: String(input.prNumber),
  });
  return `${baseUrl}/defend/pending?${params.toString()}`;
}

/**
 * Builds a GitHub Check Run payload guaranteed to be non-blocking by default
 * (`status: "completed"`, `conclusion: "neutral"`) unless the organization explicitly
 * opts into `requireCheckRun = true`.
 */
export function buildCheckRunPayload(input: BuildCheckRunInput): CheckRunRequestPayload {
  const parts = input.repoFullName.split("/");
  const owner = parts[0];
  const repo = parts[1];

  if (!owner || !repo || parts.length !== 2) {
    throw new Error(`Invalid repository full name: ${input.repoFullName}`);
  }

  const detailsUrl = buildDefenseUrl({
    appUrl: input.appUrl,
    sessionId: input.sessionId,
    repoFullName: input.repoFullName,
    prNumber: input.prNumber,
  });

  const requireCheckRun = Boolean(input.requireCheckRun);

  const summary = [
    `Ready to verify your understanding of **PR #${input.prNumber}** (\`${input.headSha.slice(0, 7)}\`) in **60 seconds**.`,
    "",
    `- **[Start 60s Defense →](${detailsUrl})**`,
    "- **Privacy:** Client-side `web-tree-sitter` WASM slicing — zero raw code or voice audio is stored on our servers.",
    requireCheckRun
      ? "- **Policy:** This team requires a passing CodeDefend verification before merge."
      : "- **Non-blocking:** This check is `neutral` and will not block your merge button.",
  ].join("\n");

  const basePayload: CheckRunRequestPayload = {
    owner,
    repo,
    name: CHECK_RUN_NAME,
    head_sha: input.headSha,
    details_url: detailsUrl,
    status: requireCheckRun ? "in_progress" : "completed",
    output: {
      title: CHECK_RUN_NAME,
      summary,
    },
  };

  if (!requireCheckRun) {
    basePayload.conclusion = "neutral";
  }

  return basePayload;
}

export async function createDefenseCheckRun(
  input: BuildCheckRunInput & {
    installationId: number;
    appId?: string;
    privateKey?: string;
  },
): Promise<CreatedCheckRun> {
  const appId = input.appId ?? process.env.GITHUB_APP_ID;
  const rawPrivateKey = input.privateKey ?? process.env.GITHUB_APP_PRIVATE_KEY;

  if (!appId || !rawPrivateKey) {
    throw new Error("Missing GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY");
  }

  const privateKey = normalizePrivateKey(rawPrivateKey);
  const app = new App({ appId, privateKey });
  const octokit = await app.getInstallationOctokit(input.installationId);
  const payload = buildCheckRunPayload(input);

  const response = await octokit.request("POST /repos/{owner}/{repo}/check-runs", {
    ...payload,
  });
  const data = response.data as { id: number; html_url?: string | null };

  return {
    checkRunId: data.id,
    htmlUrl: data.html_url ?? null,
    status: payload.status,
    conclusion: payload.conclusion ?? null,
  };
}

/**
 * Builds a `conclusion: "success"` GitHub Check Run payload after a passing defense
 * (includes the Camo cache-busted SVG badge markdown + verification URL).
 */
export function buildPassedCheckRunPayload(input: {
  repoFullName: string;
  prNumber: number;
  headSha: string;
  score: number;
  verifyUrl: string;
  badgeBaseUrl: string;
}): CheckRunRequestPayload {
  const parts = input.repoFullName.split("/");
  const owner = parts[0];
  const repo = parts[1];
  if (!owner || !repo || parts.length !== 2) {
    throw new Error(`Invalid repository full name: ${input.repoFullName}`);
  }

  const roundedScore = Math.max(0, Math.min(100, Math.round(input.score)));
  const badgeUrl = `${input.badgeBaseUrl.replace(/\/+$/, "")}/badge/${owner}/${repo}/${input.prNumber}.svg?v=${input.headSha.slice(0, 12)}`;
  const title = `CodeDefend: Verified ${roundedScore}%`;

  const summary = [
    `![CodeDefend](${badgeUrl})`,
    "",
    `Author passed the 60-second Proof-of-Understanding defense for **PR #${input.prNumber}** with **${roundedScore}%**.`,
    "",
    `- **[Verify Ed25519 Proof Card →](${input.verifyUrl})**`,
    `- **Privacy:** Zero raw source code or voice audio stored.`,
  ].join("\n");

  return {
    owner,
    repo,
    name: CHECK_RUN_NAME,
    head_sha: input.headSha,
    details_url: input.verifyUrl,
    status: "completed",
    conclusion: "success",
    output: { title, summary },
  };
}

export async function updateDefenseCheckRunSuccess(input: {
  repoFullName: string;
  prNumber: number;
  headSha: string;
  score: number;
  verifyUrl: string;
  badgeBaseUrl: string;
  installationId: number;
  appId?: string;
  privateKey?: string;
}): Promise<CreatedCheckRun> {
  const appId = input.appId ?? process.env.GITHUB_APP_ID;
  const rawPrivateKey = input.privateKey ?? process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !rawPrivateKey) {
    throw new Error("Missing GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY");
  }

  const app = new App({ appId, privateKey: normalizePrivateKey(rawPrivateKey) });
  const octokit = await app.getInstallationOctokit(input.installationId);
  const payload = buildPassedCheckRunPayload(input);

  const response = await octokit.request("POST /repos/{owner}/{repo}/check-runs", {
    ...payload,
  });
  const data = response.data as { id: number; html_url?: string | null };

  return {
    checkRunId: data.id,
    htmlUrl: data.html_url ?? null,
    status: payload.status,
    conclusion: payload.conclusion ?? null,
  };
}

export const PR_COMMENT_MARKER = "<!-- codedefend-pr-comment -->";

/**
 * Posts or updates a single sticky PR comment containing the defense link & badge status.
 * Uses an HTML marker so repeated pushes never spam duplicate comments.
 */
export async function upsertPrDefenseComment(input: {
  installationId: number;
  repoFullName: string;
  prNumber: number;
  headSha: string;
  sessionId: string | null;
  appUrl: string;
  badgeBaseUrl?: string;
  status?: "pending" | "outdated" | "verified";
  score?: number;
  verifyUrl?: string;
  appId?: string;
  privateKey?: string;
}): Promise<{ commentId: number; updated: boolean }> {
  const appId = input.appId ?? process.env.GITHUB_APP_ID;
  const rawPrivateKey = input.privateKey ?? process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId || !rawPrivateKey) {
    throw new Error("Missing GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY");
  }

  const [owner, repo] = input.repoFullName.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid repository full name: ${input.repoFullName}`);
  }

  const defenseUrl = buildDefenseUrl({
    appUrl: input.appUrl,
    sessionId: input.sessionId,
    repoFullName: input.repoFullName,
    prNumber: input.prNumber,
  });

  const badgeBase = (
    input.badgeBaseUrl ??
    process.env.NEXT_PUBLIC_EDGE_WORKER_URL ??
    input.appUrl
  ).replace(/\/+$/, "");
  const badgeUrl = `${badgeBase}/badge/${owner}/${repo}/${input.prNumber}.svg?v=${input.headSha.slice(0, 12)}`;
  const status = input.status ?? "pending";

  const lines = [PR_COMMENT_MARKER, `![CodeDefend](${badgeUrl})`, ""];
  if (status === "verified" && typeof input.score === "number") {
    lines.push(
      `✅ **PR defense passed** (${Math.round(input.score)}/100) for commit \`${input.headSha.slice(0, 7)}\`.`,
    );
    if (input.verifyUrl) {
      lines.push(`- [View signed badge](${input.verifyUrl})`);
    }
  } else if (status === "outdated") {
    lines.push(
      `⚠️ New commits were pushed (\`${input.headSha.slice(0, 7)}\`), so the previous defense badge is **outdated**.`,
    );
    lines.push(`- [Re-defend this PR in 60 seconds →](${defenseUrl})`);
  } else {
    lines.push(
      `Ready to prove you understand **PR #${input.prNumber}** (\`${input.headSha.slice(0, 7)}\`) in about a minute?`,
    );
    lines.push(`- [Start 60-second defense →](${defenseUrl})`);
  }
  const body = lines.join("\n");

  const app = new App({ appId, privateKey: normalizePrivateKey(rawPrivateKey) });
  const octokit = await app.getInstallationOctokit(input.installationId);

  const existingRes = await octokit.request(
    "GET /repos/{owner}/{repo}/issues/{issue_number}/comments",
    {
      owner,
      repo,
      issue_number: input.prNumber,
      per_page: 50,
    },
  );
  const existing = (existingRes.data as Array<{ id: number; body?: string }>).find((c) =>
    c.body?.includes(PR_COMMENT_MARKER),
  );

  if (existing) {
    await octokit.request("PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}", {
      owner,
      repo,
      comment_id: existing.id,
      body,
    });
    return { commentId: existing.id, updated: true };
  }

  const created = await octokit.request(
    "POST /repos/{owner}/{repo}/issues/{issue_number}/comments",
    {
      owner,
      repo,
      issue_number: input.prNumber,
      body,
    },
  );
  return { commentId: (created.data as { id: number }).id, updated: false };
}
