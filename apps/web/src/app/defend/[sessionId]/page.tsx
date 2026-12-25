import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { DefenseWorkbench } from "@/components/defend/defense-workbench";

interface DefendPageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ repo?: string; pr?: string }>;
}

export default async function DefendSessionPage({ params, searchParams }: DefendPageProps) {
  const { sessionId } = await params;
  const query = await searchParams;

  const isPendingUnregistered = sessionId === "pending";

  return (
    <main className="mx-auto min-h-[calc(100vh-3.5rem)] max-w-4xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[var(--primary)]">
            <ShieldCheck className="h-4 w-4" />
            <span>60-Second PR Defense Workbench</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isPendingUnregistered ? "Try Live PR Defense" : `Defense Session`}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {isPendingUnregistered && query.repo && query.pr
              ? `GitHub PR ${query.repo} #${query.pr}`
              : `Session ID: ${sessionId}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-[var(--muted)]"
          >
            Dashboard
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs text-zinc-300 transition hover:bg-[var(--muted)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>
      </div>

      <DefenseWorkbench sessionId={sessionId} />
    </main>
  );
}
