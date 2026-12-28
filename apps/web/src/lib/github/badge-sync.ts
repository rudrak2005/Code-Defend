export type EdgeBadgeStatus = "verified" | "pending" | "failed" | "outdated";

export interface SyncEdgeBadgeInput {
  repoFullName: string;
  prNumber: number;
  status: EdgeBadgeStatus;
  score?: number;
  commitSha?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Updates the Cloudflare Edge Worker cached PR badge via `POST /v1/badge/update`.
 * Non-fatal: logs and skips safely when `EDGE_WORKER_URL` or `BADGE_UPDATE_SECRET` is not configured.
 */
export async function syncEdgeBadge(input: SyncEdgeBadgeInput): Promise<boolean> {
  const baseUrl = (
    process.env.EDGE_WORKER_URL ??
    process.env.NEXT_PUBLIC_EDGE_WORKER_URL ??
    ""
  ).replace(/\/+$/, "");
  const secret = process.env.BADGE_UPDATE_SECRET?.trim();
  if (!baseUrl || !secret) return false;

  const [owner, repo] = input.repoFullName.split("/");
  if (!owner || !repo) return false;

  const fetchFn = input.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`${baseUrl}/v1/badge/update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Badge-Secret": secret,
      },
      body: JSON.stringify({
        owner,
        repo,
        pr: input.prNumber,
        status: input.status,
        score: typeof input.score === "number" ? Math.round(input.score) : undefined,
        commitSha: input.commitSha,
      }),
    });
    return res.ok;
  } catch (error) {
    console.error("Failed to sync edge badge", {
      repo: input.repoFullName,
      prNumber: input.prNumber,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
