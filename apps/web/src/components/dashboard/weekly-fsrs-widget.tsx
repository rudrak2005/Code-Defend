import { Brain, CalendarClock, Play } from "lucide-react";
import Link from "next/link";

export interface WeeklyFsrsCardItem {
  id: string;
  conceptTag: string;
  stability: number;
  difficulty: number;
  dueAt: string;
  reps: number;
  lapses: number;
  isDueNow: boolean;
}

export interface WeeklyFsrsWidgetProps {
  cards: WeeklyFsrsCardItem[];
}

export function WeeklyFsrsWidget({ cards }: WeeklyFsrsWidgetProps) {
  const dueCards = cards.filter((c) => c.isDueNow);
  const previewCards = dueCards.length > 0 ? dueCards.slice(0, 6) : cards.slice(0, 6);

  return (
    <section className="mt-8 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-950/60 text-[var(--primary)]">
            <Brain className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold">Due for 5-Min Weekly Defense</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              FSRS spaced repetition tracks weak concepts from your PR defenses (0 raw code stored).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              dueCards.length > 0
                ? "bg-amber-950/60 text-amber-300"
                : "bg-emerald-950/60 text-emerald-300"
            }`}
          >
            {dueCards.length} Due Now · {cards.length} Tracked
          </span>
          <Link
            href="/defend/pending"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" />
            Start 5-Min Drill
          </Link>
        </div>
      </div>

      {previewCards.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-[var(--border)] bg-zinc-950/50 p-4 text-xs text-[var(--muted-foreground)]">
          No weak concepts tracked yet. Complete a 60-second PR defense to automatically schedule
          your first FSRS concept cards.
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {previewCards.map((card) => (
            <div
              key={card.id}
              className={`rounded-lg border p-3 text-xs ${
                card.isDueNow
                  ? "border-amber-700/60 bg-amber-950/20"
                  : "border-[var(--border)] bg-[var(--muted)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <code className="font-semibold text-zinc-100">{card.conceptTag}</code>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    card.isDueNow ? "bg-amber-900/60 text-amber-200" : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {card.isDueNow ? "Due" : "Scheduled"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
                <span>
                  Stability: <strong className="text-zinc-200">{card.stability.toFixed(1)}d</strong>{" "}
                  · Reps: {card.reps}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3 w-3" />
                  {new Date(card.dueAt).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
