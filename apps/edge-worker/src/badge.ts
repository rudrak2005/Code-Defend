import type { Context } from "hono";
import type { Env } from "./proxy";

export type BadgeState = "verified" | "pending" | "failed" | "outdated";

export interface BadgeRecord {
  status: BadgeState;
  score?: number;
  commitSha?: string;
  updatedAtIso?: string;
}

function timingSafeSecretEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface BadgeEnv extends Env {
  BADGE_UPDATE_SECRET?: string;
}

export const BADGE_CACHE_TTL_SEC = 3600;

const localBadgeCache = new Map<string, BadgeRecord>();

export function resetLocalBadgeCache(): void {
  localBadgeCache.clear();
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildBadgeCacheKey(
  owner: string,
  repo: string,
  prNumber: number,
  commitSha?: string,
): string {
  const base = `badge:${owner.toLowerCase()}/${repo.toLowerCase()}:${prNumber}`;
  const cleanSha = commitSha
    ?.trim()
    .toLowerCase()
    .replace(/[^0-9a-f]/g, "");
  return cleanSha ? `${base}:${cleanSha.slice(0, 12)}` : base;
}

export function parsePrNumberParam(rawParam: string): number | null {
  const cleaned = rawParam.replace(/\.svg$/i, "").trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function renderBadgeSvg(record: BadgeRecord): string {
  const leftLabel = "CodeDefend";
  let rightLabel = "Pending";
  let accentColor = "#f59e0b"; // Amber

  if (record.status === "verified") {
    const score =
      typeof record.score === "number" ? Math.max(0, Math.min(100, Math.round(record.score))) : 100;
    rightLabel = `Verified ${score}%`;
    accentColor = "#10b981"; // Emerald green
  } else if (record.status === "failed") {
    const score =
      typeof record.score === "number" ? Math.max(0, Math.min(100, Math.round(record.score))) : 0;
    rightLabel = `Retry ${score}%`;
    accentColor = "#ef4444"; // Rose red
  } else if (record.status === "outdated") {
    rightLabel = "Outdated";
    accentColor = "#f97316"; // Orange
  }

  const leftWidth = Math.max(76, leftLabel.length * 7 + 16);
  const rightWidth = Math.max(66, rightLabel.length * 6.8 + 18);
  const totalWidth = leftWidth + rightWidth;
  const safeLeft = escapeXml(leftLabel);
  const safeRight = escapeXml(rightLabel);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${safeLeft}: ${safeRight}">`,
    `<title>${safeLeft}: ${safeRight}</title>`,
    `<linearGradient id="cd-grad" x2="0" y2="100%">`,
    `<stop offset="0" stop-color="#bbb" stop-opacity=".1"/>`,
    `<stop offset="1" stop-opacity=".1"/>`,
    `</linearGradient>`,
    `<clipPath id="cd-clip"><rect width="${totalWidth}" height="20" rx="3" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#cd-clip)">`,
    `<rect width="${leftWidth}" height="20" fill="#18181b"/>`,
    `<rect x="${leftWidth}" width="${rightWidth}" height="20" fill="${accentColor}"/>`,
    `<rect width="${totalWidth}" height="20" fill="url(#cd-grad)"/>`,
    `</g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">`,
    `<text x="${leftWidth / 2}" y="14" fill="#e4e4e7">${safeLeft}</text>`,
    `<text x="${leftWidth + rightWidth / 2}" y="14" fill="#09090b" font-weight="600">${safeRight}</text>`,
    `</g>`,
    `</svg>`,
  ].join("");
}

export async function computeBadgeEtag(svg: string, commitSha?: string): Promise<string> {
  const input = `${commitSha ?? ""}:${svg}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const hex = Array.from(new Uint8Array(digest).subarray(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `"cd-${hex}"`;
}

export async function readBadgeRecord(
  cacheKey: string,
  env: BadgeEnv,
  fetchFn: typeof fetch = fetch,
): Promise<{ record: BadgeRecord | null; cacheStatus: "HIT" | "MISS" }> {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, "");
    const res = await fetchFn(`${baseUrl}/get/${encodeURIComponent(cacheKey)}`, {
      headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { result?: string | null };
      if (data.result) {
        try {
          return { record: JSON.parse(data.result) as BadgeRecord, cacheStatus: "HIT" };
        } catch {
          return { record: null, cacheStatus: "MISS" };
        }
      }
      return { record: null, cacheStatus: "MISS" };
    }
  }

  const local = localBadgeCache.get(cacheKey);
  return local ? { record: local, cacheStatus: "HIT" } : { record: null, cacheStatus: "MISS" };
}

export async function writeBadgeRecord(
  cacheKey: string,
  record: BadgeRecord,
  env: BadgeEnv,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, "");
    await fetchFn(`${baseUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SET", cacheKey, JSON.stringify(record), "EX", BADGE_CACHE_TTL_SEC]]),
    });
  }
  localBadgeCache.set(cacheKey, record);
}

/**
 * Serves `GET /badge/:owner/:repo/:pr.svg` with Upstash Redis cache, ETag/304, and `?v=<sha>` Camo busting.
 * Performs 0 Postgres queries on cached reads.
 */
export async function handleBadgeGet(
  c: Context<{ Bindings: BadgeEnv }>,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const owner = c.req.param("owner") ?? "";
  const repo = c.req.param("repo") ?? "";
  const prParam = c.req.param("pr") ?? "";
  const prNumber = parsePrNumberParam(prParam);

  if (!owner || !repo || prNumber === null) {
    return c.text("Invalid badge path. Expected /badge/:owner/:repo/:pr.svg", 400);
  }

  const versionSha = c.req.query("v") ?? c.req.query("sha") ?? undefined;
  const env: BadgeEnv = c.env ?? {};
  const fetchFn = options.fetchImpl ?? fetch;

  const exactKey = buildBadgeCacheKey(owner, repo, prNumber, versionSha);
  const baseKey = buildBadgeCacheKey(owner, repo, prNumber);

  let lookup = await readBadgeRecord(exactKey, env, fetchFn);
  let record: BadgeRecord;

  if (lookup.record) {
    record = lookup.record;
  } else if (versionSha && exactKey !== baseKey) {
    // Never fall back to an older commit's Verified badge when a specific commit SHA is requested.
    const baseLookup = await readBadgeRecord(baseKey, env, fetchFn);
    if (baseLookup.record && baseLookup.record.status === "verified") {
      record = { status: "outdated", commitSha: versionSha };
    } else {
      record = baseLookup.record?.status === "outdated" ? baseLookup.record : { status: "pending" };
    }
    lookup = { record: null, cacheStatus: "MISS" };
  } else {
    record = { status: "pending" };
  }

  const svg = renderBadgeSvg(record);
  const etag = await computeBadgeEtag(svg, versionSha ?? record.commitSha);

  const ifNoneMatch = c.req.header("if-none-match");
  if (ifNoneMatch && ifNoneMatch.trim() === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": `public, max-age=${BADGE_CACHE_TTL_SEC}`,
        "X-Badge-Cache": lookup.cacheStatus,
      },
    });
  }

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": `public, max-age=${BADGE_CACHE_TTL_SEC}`,
      ETag: etag,
      "X-Badge-Cache": lookup.cacheStatus,
    },
  });
}

/**
 * Updates/invalidates the cached PR badge immediately after a defense completes.
 */
export async function handleBadgeUpdate(
  c: Context<{ Bindings: BadgeEnv }>,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const env: BadgeEnv = c.env ?? {};
  // Fail closed: refuse unsigned badge updates when BADGE_UPDATE_SECRET is not configured.
  if (!env.BADGE_UPDATE_SECRET) {
    return c.json({ error: "Badge update secret is not configured." }, 503);
  }
  const supplied = c.req.header("x-badge-secret") ?? "";
  if (!timingSafeSecretEqual(supplied, env.BADGE_UPDATE_SECRET)) {
    return c.json({ error: "Unauthorized badge update." }, 401);
  }

  let body: {
    owner?: unknown;
    repo?: unknown;
    pr?: unknown;
    status?: unknown;
    score?: unknown;
    commitSha?: unknown;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  if (
    typeof body.owner !== "string" ||
    typeof body.repo !== "string" ||
    typeof body.pr !== "number" ||
    !Number.isInteger(body.pr) ||
    body.pr <= 0 ||
    (body.status !== "verified" &&
      body.status !== "pending" &&
      body.status !== "failed" &&
      body.status !== "outdated")
  ) {
    return c.json({ error: "Invalid badge update payload." }, 400);
  }

  const record: BadgeRecord = {
    status: body.status,
    score: typeof body.score === "number" ? Math.round(body.score) : undefined,
    commitSha: typeof body.commitSha === "string" ? body.commitSha : undefined,
    updatedAtIso: new Date().toISOString(),
  };

  const fetchFn = options.fetchImpl ?? fetch;
  const baseKey = buildBadgeCacheKey(body.owner, body.repo, body.pr);
  await writeBadgeRecord(baseKey, record, env, fetchFn);

  if (record.commitSha) {
    const shaKey = buildBadgeCacheKey(body.owner, body.repo, body.pr, record.commitSha);
    await writeBadgeRecord(shaKey, record, env, fetchFn);
  }

  return c.json({ ok: true, key: baseKey, record }, 200);
}
