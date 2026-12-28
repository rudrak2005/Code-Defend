import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type DefenseStage = "choose" | "answer" | "result";

const STEPS: Array<{ id: DefenseStage; label: string }> = [
  { id: "choose", label: "Choose code" },
  { id: "answer", label: "Answer" },
  { id: "result", label: "Result" },
];

export interface DefenseProgressBarProps {
  stage: DefenseStage;
}

export function DefenseProgressBar({ stage }: DefenseProgressBarProps) {
  const activeIdx = STEPS.findIndex((s) => s.id === stage);
  const progressPct = activeIdx === 0 ? 15 : activeIdx === 1 ? 58 : 100;

  return (
    <div className="mb-6" aria-label="Defense progress">
      <ol className="flex items-center justify-between gap-2 text-sm">
        {STEPS.map((step, idx) => {
          const isComplete = idx < activeIdx;
          const isCurrent = idx === activeIdx;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? "step" : undefined}
              className="flex min-w-0 items-center gap-2"
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                  isComplete
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--text-on-accent)]"
                    : isCurrent
                      ? "border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-muted)]",
                )}
              >
                {isComplete ? (
                  <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  idx + 1
                )}
              </span>
              <span
                className={cn(
                  "truncate font-medium",
                  isCurrent
                    ? "text-[var(--text)]"
                    : isComplete
                      ? "text-[var(--accent)]"
                      : "text-[var(--text-muted)]",
                )}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-raised)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
