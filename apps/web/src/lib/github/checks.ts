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
  conclusion?: "neutral";
  output: {
    title: string;
    summary: string;
  };
}

export interface CreatedCheckRun {
  checkRunId: number;
  htmlUrl: string | null;
  status: CheckRunRequestPayload["status"];
  conclusion: "neutral" | null;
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
