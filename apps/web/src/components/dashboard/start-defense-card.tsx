"use client";

import { ArrowRight, FileCode2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldInputClass } from "@/components/ui/field";
import { parsePrUrl } from "@/lib/defense/diff-auto-detect";

interface DiffPreviewResponse {
  owner: string;
  repo: string;
  prNumber: number;
  diff: string;
  stats: {
    keptCount: number;
    skippedCount: number;
  };
}

export function StartDefenseCard() {
  const router = useRouter();
  const [prUrl, setPrUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [diffPreview, setDiffPreview] = useState<DiffPreviewResponse | null>(null);

  function handleStart(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);

    const parsed = parsePrUrl(prUrl);
    if (!parsed) {
      setError(
        "That doesn't look like a GitHub PR link. Paste a full URL like https://github.com/owner/repo/pull/42.",
      );
      return;
    }

    const params = new URLSearchParams({
      repo: `${parsed.owner}/${parsed.repo}`,
      pr: String(parsed.prNumber),
    });
    router.push(`/defend/pending?${params.toString()}`);
  }

  async function handlePreview(): Promise<void> {
    setError(null);
    setDiffPreview(null);

    const parsed = parsePrUrl(prUrl);
    if (!parsed) {
      setError(
        "Paste a full GitHub PR URL (like https://github.com/owner/repo/pull/42) before previewing.",
      );
      return;
    }

    setPreviewLoading(true);
    try {
      const params = new URLSearchParams({
        owner: parsed.owner,
        repo: parsed.repo,
        pr: String(parsed.prNumber),
      });
      const response = await fetch(`/api/v1/pr/diff?${params.toString()}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          body.error
            ? `${body.error} Make sure the PR URL is right and your account has access to the repo.`
            : "Could not load PR changes. Double-check the URL and try again.",
        );
      }
      const data = (await response.json()) as DiffPreviewResponse;
      setDiffPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load PR changes.");
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <Card variant="action" className="border-[var(--accent-border)]">
      <div className="mb-4">
        <h2 className="cd-h2 text-[var(--text)]">Start a defense</h2>
        <p className="cd-body mt-1 text-[var(--text-muted)]">
          Paste a GitHub pull request link to answer 3 short questions about it.
        </p>
      </div>

      <form onSubmit={handleStart} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          value={prUrl}
          onChange={(e) => setPrUrl(e.target.value)}
          placeholder="https://github.com/owner/repo/pull/42"
          aria-label="GitHub pull request URL"
          className={`${fieldInputClass} flex-1`}
        />

        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1 sm:flex-none">
            <span>Start defense</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="secondary"
            loading={previewLoading}
            onClick={() => void handlePreview()}
          >
            {!previewLoading ? (
              <FileCode2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : null}
            <span>Preview</span>
          </Button>
        </div>
      </form>

      {error ? (
        <StatusAlert tone="error" className="mt-4">
          {error}
        </StatusAlert>
      ) : null}

      {diffPreview ? (
        <div className="mt-5 border-t border-[var(--border)] pt-4 space-y-3">
          <p className="cd-caption">
            {diffPreview.stats.keptCount} code file(s)
            {diffPreview.stats.skippedCount > 0
              ? ` · ${diffPreview.stats.skippedCount} generated/binary file(s) skipped`
              : ""}
          </p>

          {diffPreview.diff ? (
            <pre className="max-h-80 overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-4 font-mono text-sm leading-relaxed text-[var(--text)]">
              {diffPreview.diff}
            </pre>
          ) : (
            <p className="cd-body text-[var(--text-muted)]">
              No reviewable code changes found in this PR.
            </p>
          )}
        </div>
      ) : null}
    </Card>
  );
}
