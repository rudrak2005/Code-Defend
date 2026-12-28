import { CalendarClock, Play } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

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
  const hasDue = dueCards.length > 0;
  const previewCards = hasDue ? dueCards.slice(0, 6) : cards.slice(0, 6);

  return (
    <Card variant="info">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="cd-h3 text-[var(--text)]">Weekly revision</h2>
          <p className="cd-body mt-1 text-[var(--text-muted)]">
            {hasDue
              ? `${dueCards.length} topic(s) ready to review in a quick 5-minute drill.`
              : "Nothing due right now — topics from past defenses will show up here."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {cards.length > 0 ? (
            <span
              className={cn(
                "text-sm font-medium",
                hasDue ? "text-[var(--warning)]" : "text-[var(--accent)]",
              )}
            >
              {hasDue ? `${dueCards.length} due now` : "All caught up"}
            </span>
          ) : null}

          {hasDue ? (
            <Link href="/defend/pending" className={cn(buttonVariants({ variant: "secondary" }))}>
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Start 5-min drill</span>
            </Link>
          ) : (
            <Button variant="secondary" disabled title="Nothing is due for weekly revision yet">
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Start 5-min drill</span>
            </Button>
          )}
        </div>
      </div>

      {previewCards.length === 0 ? (
        <div className="mt-5 flex flex-col items-start justify-between gap-4 border-t border-[var(--border)] pt-5 sm:flex-row sm:items-center">
          <p className="cd-body text-[var(--text-muted)]">
            No revision topics yet. Complete a quick defense and weak spots will appear here.
          </p>
          <Link
            href="/defend/pending?demo=1"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            Try a demo defense
          </Link>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {previewCards.map((card) => (
            <li key={card.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-[var(--text)]">
                  {card.conceptTag.replace(/-/g, " ")}
                </span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    card.isDueNow ? "text-[var(--warning)]" : "text-[var(--text-muted)]",
                  )}
                >
                  {card.isDueNow ? "Due now" : "Upcoming"}
                </span>
              </div>
              <div className="cd-caption flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  Revise by{" "}
                  {new Date(card.dueAt).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
