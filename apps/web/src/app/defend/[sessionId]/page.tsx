import { DefenseWorkbench } from "@/components/defend/defense-workbench";

interface DefendPageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ repo?: string; pr?: string; demo?: string }>;
}

export default async function DefendSessionPage({ params, searchParams }: DefendPageProps) {
  const { sessionId } = await params;
  const query = await searchParams;

  const isPendingUnregistered = sessionId === "pending";
  const initialDemo = query.demo === "1";
  const initialPrUrl =
    query.repo && query.pr ? `https://github.com/${query.repo}/pull/${query.pr}` : "";

  return (
    <main className="cd-container min-h-[calc(100vh-3.5rem)] max-w-5xl py-8 sm:py-10">
      <div className="border-b border-[var(--border)] pb-6">
        <h1 className="cd-h1 text-[var(--text)]">
          {isPendingUnregistered ? "Defend a PR" : "PR defense"}
        </h1>
        <p className="cd-body mt-1 text-[var(--text-muted)]">
          {query.repo && query.pr
            ? `${query.repo} #${query.pr}`
            : "Explain your code changes in about a minute — no docs needed."}
        </p>
      </div>

      <DefenseWorkbench
        sessionId={sessionId}
        initialDemo={initialDemo}
        initialPrUrl={initialPrUrl}
      />
    </main>
  );
}
