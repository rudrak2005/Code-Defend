export const MAX_FILE_DIFF_BYTES = 512 * 1024; // 512 KB per file safety cap
export const MAX_TOTAL_DIFF_BYTES = 10 * 1024 * 1024; // 10 MB total PR diff cap
const MAX_ETAG_CACHE_ENTRIES = 100;

const LOCKFILE_BASENAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "gemfile.lock",
  "poetry.lock",
  "composer.lock",
  "go.sum",
  "pipfile.lock",
  "uv.lock",
]);

const SKIPPED_EXTENSIONS = [
  ".min.js",
  ".min.css",
  ".bundle.js",
  ".js.map",
  ".css.map",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svg",
  ".avif",
  ".bmp",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".zip",
  ".tar",
  ".gz",
  ".7z",
  ".mp3",
  ".mp4",
  ".webm",
  ".mov",
  ".wasm",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
];

const SKIPPED_PATH_PREFIXES = ["node_modules/", ".next/", "dist/", "build/", "out/", "coverage/"];

export interface SkippedFileInfo {
  filePath: string;
  reason: "lockfile" | "minified_or_generated" | "binary_or_media" | "oversized";
}

export interface FilteredDiffResult {
  filteredDiff: string;
  keptFiles: string[];
  skippedFiles: SkippedFileInfo[];
  totalBytesBefore: number;
  totalBytesAfter: number;
}

export function classifySkippedFile(filePath: string): SkippedFileInfo["reason"] | null {
  const normalized = filePath.replace(/^\/+/, "").toLowerCase();
  const segments = normalized.split("/");
  const baseName = segments[segments.length - 1] ?? normalized;

  if (LOCKFILE_BASENAMES.has(baseName)) {
    return "lockfile";
  }

  for (const prefix of SKIPPED_PATH_PREFIXES) {
    if (normalized.startsWith(prefix) || normalized.includes(`/${prefix}`)) {
      return "minified_or_generated";
    }
  }

  for (const ext of SKIPPED_EXTENSIONS) {
    if (baseName.endsWith(ext)) {
      if (ext === ".min.js" || ext === ".min.css" || ext === ".bundle.js" || ext.endsWith(".map")) {
        return "minified_or_generated";
      }
      return "binary_or_media";
    }
  }

  return null;
}

function extractFilePathFromSection(section: string): string {
  const firstLine = section.split(/\r?\n/, 1)[0] ?? "";
  const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(firstLine);
  if (match?.[2]) {
    return match[2];
  }
  return "unknown";
}

export function filterUnifiedDiff(rawDiff: string): FilteredDiffResult {
  const totalBytesBefore = Buffer.byteLength(rawDiff, "utf8");
  if (!rawDiff.trim()) {
    return {
      filteredDiff: "",
      keptFiles: [],
      skippedFiles: [],
      totalBytesBefore,
      totalBytesAfter: 0,
    };
  }

  const sections = rawDiff.split(/(?=^diff --git )/m).filter((s) => s.trim().length > 0);
  const keptSections: string[] = [];
  const keptFiles: string[] = [];
  const skippedFiles: SkippedFileInfo[] = [];
  let runningBytes = 0;

  for (const section of sections) {
    const filePath = extractFilePathFromSection(section);
    const pathReason = classifySkippedFile(filePath);
    if (pathReason) {
      skippedFiles.push({ filePath, reason: pathReason });
      continue;
    }

    if (section.includes("GIT binary patch") || /^Binary files .+ differ$/m.test(section)) {
      skippedFiles.push({ filePath, reason: "binary_or_media" });
      continue;
    }

    const sectionBytes = Buffer.byteLength(section, "utf8");
    if (sectionBytes > MAX_FILE_DIFF_BYTES || runningBytes + sectionBytes > MAX_TOTAL_DIFF_BYTES) {
      skippedFiles.push({ filePath, reason: "oversized" });
      continue;
    }

    keptSections.push(section.trimEnd());
    keptFiles.push(filePath);
    runningBytes += sectionBytes;
  }

  const filteredDiff = keptSections.join("\n\n");
  return {
    filteredDiff,
    keptFiles,
    skippedFiles,
    totalBytesBefore,
    totalBytesAfter: Buffer.byteLength(filteredDiff, "utf8"),
  };
}

interface EtagCacheEntry {
  etag: string;
  result: FilteredDiffResult;
  cachedAt: number;
}

const etagCache = new Map<string, EtagCacheEntry>();

export function clearDiffEtagCache(): void {
  etagCache.clear();
}

function setEtagCache(key: string, entry: EtagCacheEntry): void {
  if (etagCache.size >= MAX_ETAG_CACHE_ENTRIES) {
    const oldestKey = etagCache.keys().next().value;
    if (typeof oldestKey === "string") {
      etagCache.delete(oldestKey);
    }
  }
  etagCache.set(key, entry);
}

interface GitHubPrFileItem {
  filename: string;
  status: string;
  patch?: string;
}

export interface FetchPrDiffInput {
  owner: string;
  repo: string;
  prNumber: number;
  githubToken?: string | null;
  clientEtag?: string | null;
  fetchImpl?: typeof fetch;
}

export interface FetchPrDiffOutput extends FilteredDiffResult {
  etag: string | null;
  cached: boolean;
  fallbackUsed: boolean;
}

async function fetchDiffViaFilesFallback(params: {
  owner: string;
  repo: string;
  prNumber: number;
  headers: Record<string, string>;
  fetchFn: typeof fetch;
}): Promise<FilteredDiffResult> {
  const assembledSections: string[] = [];
  const skippedFiles: SkippedFileInfo[] = [];

  for (let page = 1; page <= 3; page++) {
    const url = `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/pulls/${params.prNumber}/files?per_page=100&page=${page}`;
    const res = await params.fetchFn(url, {
      headers: {
        ...params.headers,
        Accept: "application/vnd.github+json",
      },
    });

    if (!res.ok) {
      throw new Error(`GitHub files fallback failed (${res.status})`);
    }

    const files = (await res.json()) as GitHubPrFileItem[];
    if (!Array.isArray(files) || files.length === 0) break;

    for (const file of files) {
      const reason = classifySkippedFile(file.filename);
      if (reason) {
        skippedFiles.push({ filePath: file.filename, reason });
        continue;
      }
      if (!file.patch) {
        skippedFiles.push({ filePath: file.filename, reason: "binary_or_media" });
        continue;
      }
      assembledSections.push(
        `diff --git a/${file.filename} b/${file.filename}\n--- a/${file.filename}\n+++ b/${file.filename}\n${file.patch}`,
      );
    }

    if (files.length < 100) break;
  }

  const filtered = filterUnifiedDiff(assembledSections.join("\n\n"));
  return {
    ...filtered,
    skippedFiles: [...skippedFiles, ...filtered.skippedFiles],
  };
}

export async function fetchPullRequestDiff(input: FetchPrDiffInput): Promise<FetchPrDiffOutput> {
  const fetchFn = input.fetchImpl ?? fetch;
  const cacheKey = `${input.owner}/${input.repo}#${input.prNumber}:${input.githubToken ? "auth" : "pub"}`;
  const cachedEntry = etagCache.get(cacheKey);

  const headers: Record<string, string> = {
    Accept: "application/vnd.github.v3.diff",
    "User-Agent": "CodeDefend-App",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  if (input.githubToken) {
    headers.Authorization = `Bearer ${input.githubToken}`;
  }

  const etagToSend = input.clientEtag ?? cachedEntry?.etag ?? null;
  if (etagToSend) {
    headers["If-None-Match"] = etagToSend;
  }

  const diffUrl = `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/pulls/${input.prNumber}`;
  const response = await fetchFn(diffUrl, { headers });

  if (response.status === 304 && cachedEntry) {
    return {
      ...cachedEntry.result,
      etag: cachedEntry.etag,
      cached: true,
      fallbackUsed: false,
    };
  }

  if (response.status === 406) {
    const fallbackResult = await fetchDiffViaFilesFallback({
      owner: input.owner,
      repo: input.repo,
      prNumber: input.prNumber,
      headers,
      fetchFn,
    });
    return {
      ...fallbackResult,
      etag: response.headers.get("etag"),
      cached: false,
      fallbackUsed: true,
    };
  }

  if (!response.ok) {
    throw new Error(`GitHub PR diff request failed (${response.status})`);
  }

  const rawDiff = await response.text();
  const filtered = filterUnifiedDiff(rawDiff);
  const etag = response.headers.get("etag");

  if (etag) {
    setEtagCache(cacheKey, {
      etag,
      result: filtered,
      cachedAt: Date.now(),
    });
  }

  return {
    ...filtered,
    etag,
    cached: false,
    fallbackUsed: false,
  };
}
