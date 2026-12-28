export default function DashboardLoading() {
  return (
    <main
      className="cd-container min-h-[calc(100vh-3.5rem)] max-w-5xl space-y-6 py-8 sm:py-10"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <div className="space-y-2 border-b border-[var(--border)] pb-6">
        <div className="h-8 w-40 animate-pulse rounded-[8px] bg-[var(--surface-raised)]" />
        <div className="h-4 w-56 animate-pulse rounded-[8px] bg-[var(--surface)]" />
      </div>
      <div className="h-36 animate-pulse rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)]" />
      <div className="h-24 animate-pulse rounded-[12px] border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-52 animate-pulse rounded-[12px] border border-[var(--border)] bg-[var(--surface)]" />
    </main>
  );
}
