export const DEFAULT_ANONYMIZED_REPO = "Private Fintech API";

export interface ProofCardAxes {
  intent: number;
  edgeCase: number;
  curveball: number;
  security: number;
}

export interface ProofCardData {
  slug: string;
  repoFullName: string;
  prNumber: number;
  commitSha: string;
  username: string;
  overallScore: number;
  passed: boolean;
  axes: ProofCardAxes;
  isVerified: boolean;
  createdAtIso: string;
}

function clampAxis(val: unknown): number {
  const num = typeof val === "number" && Number.isFinite(val) ? val : 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function parseRubricAxes(rubricJson: Record<string, unknown> | null): ProofCardAxes {
  if (!rubricJson) {
    return { intent: 0, edgeCase: 0, curveball: 0, security: 0 };
  }
  return {
    intent: clampAxis(rubricJson.intent_score),
    edgeCase: clampAxis(rubricJson.edge_case_score),
    curveball: clampAxis(rubricJson.curveball_score),
    security: clampAxis(rubricJson.security_score),
  };
}

export function resolveDisplayRepoName(
  repoFullName: string,
  anonymize: boolean,
  customLabel?: string,
): string {
  if (!anonymize) return repoFullName;
  const cleaned = customLabel?.trim();
  return cleaned || DEFAULT_ANONYMIZED_REPO;
}

export function buildProofMarkdownBadge(
  data: ProofCardData,
  options: {
    appUrl: string;
    badgeBaseUrl: string;
    anonymize?: boolean;
    customLabel?: string;
  },
): string {
  const appBase = options.appUrl.replace(/\/+$/, "");
  const badgeBase = options.badgeBaseUrl.replace(/\/+$/, "");
  const displayName = resolveDisplayRepoName(
    data.repoFullName,
    Boolean(options.anonymize),
    options.customLabel,
  );
  const shortSha = data.commitSha.slice(0, 12);
  const proofUrl = options.anonymize
    ? `${appBase}/proof/${encodeURIComponent(data.slug)}?anon=1`
    : `${appBase}/proof/${encodeURIComponent(data.slug)}`;

  const parts = data.repoFullName.split("/");
  const owner = parts[0] ?? "org";
  const repo = parts[1] ?? "repo";
  const badgeUrl = options.anonymize
    ? `${badgeBase}/badge/private/repo/${data.prNumber}.svg?v=${shortSha}`
    : `${badgeBase}/badge/${owner}/${repo}/${data.prNumber}.svg?v=${shortSha}`;

  return `[![CodeDefend Verified ${data.overallScore}% (${displayName})](${badgeUrl})](${proofUrl})`;
}

export function buildSocialShareUrls(
  proofUrl: string,
  data: ProofCardData,
  options: { anonymize?: boolean; customLabel?: string } = {},
): { xUrl: string; linkedInUrl: string } {
  const displayName = resolveDisplayRepoName(
    data.repoFullName,
    Boolean(options.anonymize),
    options.customLabel,
  );
  const text = `Passed my 60s CodeDefend Proof-of-Understanding on ${displayName} PR #${data.prNumber} with ${data.overallScore}/100 (Ed25519 verified, zero raw code stored).`;
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(proofUrl)}`;
  const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(proofUrl)}`;
  return { xUrl, linkedInUrl };
}

export function buildDemoProofCard(slug: string): ProofCardData {
  return {
    slug,
    repoFullName: "rudrak2005/Code-Defend",
    prNumber: 42,
    commitSha: "37ebac1abcdef",
    username: "rudrak2005",
    overallScore: 92,
    passed: true,
    axes: {
      intent: 95,
      edgeCase: 88,
      curveball: 95,
      security: 90,
    },
    isVerified: true,
    createdAtIso: "2026-12-27T16:15:00.000Z",
  };
}
