import { cn } from "@/lib/utils";

/* Consistent 40px height and 8px radius matching all buttons */
export const fieldInputClass = cn(
  "h-10 w-full rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-3.5 text-sm text-[var(--text)]",
  "placeholder:text-[var(--text-muted)] transition-colors",
  "hover:border-[var(--border-hover)]",
  "focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

export const fieldTextareaClass = cn(
  "w-full rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3.5 text-sm text-[var(--text)]",
  "placeholder:text-[var(--text-muted)] transition-colors",
  "hover:border-[var(--border-hover)]",
  "focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

export const fieldLabelClass = "block text-sm font-medium text-[var(--text)]";
export const fieldHintClass = "mt-1 text-xs text-[var(--text-muted)]";
