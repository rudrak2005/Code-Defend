import { ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--muted)] px-4 py-1.5 text-sm text-[var(--primary)]">
        <ShieldCheck className="h-4 w-4" />
        <span>Day 1 Foundation Ready</span>
      </div>

      <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
        Defend every AI PR in <span className="text-[var(--primary)]">60 seconds</span>.
      </h1>

      <p className="mt-6 max-w-2xl text-lg text-[var(--muted-foreground)]">
        Client-side <code className="text-zinc-200">web-tree-sitter</code> AST slicing, zero raw
        code retention, BYOK AI keys, and cryptographically signed Proof-of-Understanding PR badges.
      </p>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-4 text-sm text-[var(--muted-foreground)]">
        <span className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5">
          Web Health: <code className="text-emerald-400">/api/health</code>
        </span>
        <span className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5">
          Edge Worker: <code className="text-emerald-400">:8787/health</code>
        </span>
      </div>
    </main>
  );
}
