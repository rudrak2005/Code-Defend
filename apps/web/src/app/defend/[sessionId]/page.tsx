import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";

interface DefendPageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ repo?: string; pr?: string }>;
}

export default async function DefendSessionPage({ params, searchParams }: DefendPageProps) {
  const { sessionId } = await params;
  const query = await searchParams;

  const isPendingUnregistered = sessionId === "pending";

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-2xl flex-col items-center justify-center px-6 py-16">
      <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-xl">
        <div className="mb-4 flex items-center gap-2 text-sm font-medium text-[var(--primary)]">
          <ShieldCheck className="h-5 w-5" />
          <span>60-Second PR Defense</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight">
          {isPendingUnregistered ? "Sign in to start your PR defense" : "Defense session ready"}
        </h1>

        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          {isPendingUnregistered && query.repo && query.pr
            ? `GitHub PR ${query.repo} #${query.pr} triggered a non-blocking CodeDefend check. Sign in with GitHub to launch your 60-second defense.`
            : `Session ID: ${sessionId}`}
        </p>

        <div className="mt-6 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4 text-xs leading-relaxed text-[var(--muted-foreground)]">
          Ready: PR diff fetching, client-side{" "}
          <code className="text-zinc-200">web-tree-sitter</code> WASM AST slicing, cognitive
          complexity ranking, and secret redaction. Next up (Days 13–18): 3 surgical questions,
          15-second live curveball, voice transcription, and 4-axis rubric grading.
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {isPendingUnregistered ? (
            <Link
              href="/login"
              className="inline-flex items-center rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
            >
              Sign in with GitHub
            </Link>
          ) : (
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
            >
              Open Dashboard
            </Link>
          )}
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm text-zinc-300 transition hover:bg-[var(--muted)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
