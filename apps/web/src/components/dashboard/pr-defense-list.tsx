"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { StatusAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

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

export function PrDefenseList() {
  const [sessions, setSessions] = useState<DefenseSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/sessions");
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          body.error
            ? `${body.error} Click Retry, or sign out and sign back in if this keeps happening.`
            : "Could not load your defenses. Check your internet connection and click Retry.",
        );
      }
      const data = (await response.json()) as { sessions: DefenseSessionItem[] };
      setSessions(data.sessions);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load your defenses. Check your internet connection and click Retry.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  return (
    <Card variant="info">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="cd-h3 text-[var(--text)]">Recent defenses</h2>
        <Button variant="secondary" loading={loading} onClick={() => void loadSessions()}>
          {!loading ? (
            <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          ) : null}
          <span>Refresh</span>
        </Button>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-14 animate-pulse rounded-[8px] bg-[var(--surface-raised)]"
            />
          ))}
        </div>
      ) : error ? (
        <StatusAlert tone="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="dangerOutline" onClick={() => void loadSessions()}>
              Retry
            </Button>
          </div>
        </StatusAlert>
      ) : sessions.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-4 border-t border-[var(--border)] pt-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-[var(--text)]">No defenses yet</p>
            <p className="cd-body mt-1 text-[var(--text-muted)]">
              Paste a GitHub pull request link above, or try our sample PR with no setup.
            </p>
          </div>
          <Link
            href="/defend/pending?demo=1"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            Try a sample PR
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text)]">
                  {s.repoFullName}{" "}
                  <span className="font-normal text-[var(--text-muted)]">#{s.prNumber}</span>
                </p>
                <p className="cd-caption mt-1">
                  {new Date(s.createdAt).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                  })}{" "}
                  · {s.mode === "voice" ? "Voice" : "Text"}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "text-sm font-medium",
                    s.passed ? "text-[var(--accent)]" : "text-[var(--warning)]",
                  )}
                >
                  {s.passed && s.overallScore !== null ? `Verified ${s.overallScore}%` : "Pending"}
                </span>
                <Link
                  href={`/defend/${s.id}`}
                  className={cn(buttonVariants({ variant: "secondary" }))}
                >
                  <span>{s.passed ? "View" : "Defend"}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
