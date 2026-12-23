import { ArrowRight, Github, ShieldCheck } from "lucide-react";
import Link from "next/link";

export default function HomePage() {
  const edgeWorkerUrl = (
    process.env.NEXT_PUBLIC_EDGE_WORKER_URL ?? "http://localhost:8787"
  ).replace(/\/+$/, "");

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-4xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--muted)] px-4 py-1.5 text-sm text-[var(--primary)]">
        <ShieldCheck className="h-4 w-4" />
        <span>60-Second AI PR Defense · Zero Raw Code Retention</span>
      </div>

      <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
        Defend every AI PR in <span className="text-[var(--primary)]">60 seconds</span>.
      </h1>

      <p className="mt-6 max-w-2xl text-lg text-[var(--muted-foreground)]">
        Client-side <code className="text-zinc-200">web-tree-sitter</code> AST slicing, complexity
        ranking, secret redaction, BYOK AI keys, and cryptographically signed Proof-of-Understanding
        PR badges.
      </p>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
        >
          <span>Open Dashboard</span>
          <ArrowRight className="h-4 w-4" />
        </Link>

        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-5 py-3 text-sm font-medium text-zinc-100 transition hover:bg-[var(--muted)]"
        >
          <Github className="h-4 w-4" />
          <span>Sign in with GitHub</span>
        </Link>

        <Link
          href="/defend/pending"
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-5 py-3 text-sm font-medium text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-zinc-100"
        >
          <span>Defense View</span>
        </Link>
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--muted-foreground)]">
        <Link
          href="/api/health"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 transition hover:border-emerald-700"
        >
          Web Health: <code className="text-emerald-400">/api/health</code>
        </Link>
        <Link
          href="/api/health/db"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 transition hover:border-emerald-700"
        >
          DB Health: <code className="text-emerald-400">/api/health/db</code>
        </Link>
        <a
          href={`${edgeWorkerUrl}/health`}
          target="_blank"
          rel="noreferrer"
          className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 transition hover:border-emerald-700"
        >
          Edge Worker: <code className="text-emerald-400">/health</code>
        </a>
      </div>
    </main>
  );
}
