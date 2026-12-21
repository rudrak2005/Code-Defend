"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  FileCode2,
  GitPullRequest,
  Loader2,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";

interface DefenseSessionItem {
  id: string;
  repoFullName: string;
  prNumber: number;
  commitSha: string;
  mode: "voice" | "text";
  overallScore: number | null;
  passed: boolean;
  publicSlug: string | null;
  createdAt: string;
}

interface DiffPreviewResponse {
  owner: string;
  repo: string;
  prNumber: number;
  diff: string;
  keptFiles: string[];
  skippedFiles: Array<{ filePath: string; reason: string }>;
  cached: boolean;
  fallbackUsed: boolean;
  stats: {
    bytesBefore: number;
    bytesAfter: number;
    keptCount: number;
    skippedCount: number;
  };
}

export function PrDefenseList() {
  const [sessions, setSessions] = useState<DefenseSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [repoInput, setRepoInput] = useState("");
  const [prInput, setPrInput] = useState("");
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [diffPreview, setDiffPreview] = useState<DiffPreviewResponse | null>(null);

  const loadSessions = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/sessions");
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Failed to load PR sessions (${response.status})`);
      }
      const data = (await response.json()) as { sessions: DefenseSessionItem[] };
      setSessions(data.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PR sessions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleLoadDiff(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setDiffError(null);
    setDiffPreview(null);

    const [owner, repo] = repoInput.trim().split("/");
    const pr = Number(prInput.trim());

    if (!owner || !repo || !Number.isInteger(pr) || pr <= 0) {
      setDiffError("Enter a valid repository (owner/repo) and positive PR number.");
      return;
    }

    setDiffLoading(true);
    try {
      const params = new URLSearchParams({ owner, repo, pr: String(pr) });
      const response = await fetch(`/api/v1/pr/diff?${params.toString()}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Failed to fetch PR diff (${response.status})`);
      }
      const data = (await response.json()) as DiffPreviewResponse;
      setDiffPreview(data);
    } catch (err) {
      setDiffError(err instanceof Error ? err.message : "Failed to fetch PR diff");
    } finally {
      setDiffLoading(false);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitPullRequest className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-base font-semibold">Recent PR Defenses</h2>
          </div>
          <button
            type="button"
            onClick={() => void loadSessions()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-[var(--muted)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="space-y-3" aria-busy="true">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--muted)]"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-xs text-red-300"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="cursor-pointer rounded border border-red-800 px-2.5 py-1 text-red-200 hover:bg-red-900/40"
            >
              Retry
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border)] p-8 text-center">
            <p className="text-sm font-medium text-zinc-200">No PR defenses yet</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Open a Pull Request on a repo with the CodeDefend GitHub App installed, or preview any
              PR diff below.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    {s.repoFullName}{" "}
                    <span className="text-[var(--muted-foreground)]">#{s.prNumber}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    Commit <code>{s.commitSha.slice(0, 7)}</code> · Mode: {s.mode}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      s.passed
                        ? "bg-emerald-950/60 text-emerald-300"
                        : "bg-amber-950/60 text-amber-300"
                    }`}
                  >
                    {s.passed && s.overallScore !== null
                      ? `Verified ${s.overallScore}%`
                      : "Pending Defense"}
                  </span>
                  <Link
                    href={`/defend/${s.id}`}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
                  >
                    Defend
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="mb-4 flex items-center gap-2">
          <FileCode2 className="h-5 w-5 text-[var(--primary)]" />
          <div>
            <h2 className="text-base font-semibold">Live PR Diff Preview</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              Streamed with ETag caching — lockfiles, minified bundles, and binaries auto-skipped;
              zero DB persistence.
            </p>
          </div>
        </div>

        <form onSubmit={handleLoadDiff} className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1 text-xs text-[var(--muted-foreground)]">
            Repository (owner/repo)
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="rudrak2005/skill-drill-code"
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
            />
          </label>

          <label className="w-28 text-xs text-[var(--muted-foreground)]">
            PR #
            <input
              type="number"
              min={1}
              value={prInput}
              onChange={(e) => setPrInput(e.target.value)}
              placeholder="1"
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
            />
          </label>

          <button
            type="submit"
            disabled={diffLoading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
          >
            {diffLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span>{diffLoading ? "Loading diff..." : "Load Diff"}</span>
          </button>
        </form>

        {diffError ? (
          <p role="alert" className="mt-3 text-xs text-red-400">
            {diffError}
          </p>
        ) : null}

        {diffPreview ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-emerald-300">
                Kept: {diffPreview.stats.keptCount} files
              </span>
              <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-amber-300">
                Skipped: {diffPreview.stats.skippedCount} files
              </span>
              <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-zinc-300">
                ETag Cache: {diffPreview.cached ? "HIT (304)" : "MISS"}
              </span>
              {diffPreview.fallbackUsed ? (
                <span className="rounded-md border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-sky-300">
                  Files Endpoint Fallback
                </span>
              ) : null}
            </div>

            {diffPreview.diff ? (
              <pre className="max-h-96 overflow-auto rounded-lg border border-[var(--border)] bg-zinc-950 p-4 text-xs leading-relaxed text-zinc-200">
                {diffPreview.diff}
              </pre>
            ) : (
              <p className="text-xs text-[var(--muted-foreground)]">
                All changed files were skipped (lockfiles, minified assets, or binaries).
              </p>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
