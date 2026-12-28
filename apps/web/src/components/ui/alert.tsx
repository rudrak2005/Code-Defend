import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AlertTone = "success" | "error" | "warning" | "info";

const TONE_CLASSES: Record<AlertTone, string> = {
  success: "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--text)]",
  error: "border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--text)]",
  warning: "border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--text)]",
  info: "border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)]",
};

const TONE_ICONS: Record<AlertTone, typeof Info> = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const ICON_COLORS: Record<AlertTone, string> = {
  success: "text-[var(--accent)]",
  error: "text-[var(--danger)]",
  warning: "text-[var(--warning)]",
  info: "text-[var(--text-muted)]",
};

export interface StatusAlertProps {
  tone: AlertTone;
  children: ReactNode;
  className?: string;
}

export function StatusAlert({ tone, children, className }: StatusAlertProps) {
  const Icon = TONE_ICONS[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-[8px] border px-4 py-3 text-sm leading-relaxed",
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon
        className={cn("mt-0.5 h-4 w-4 shrink-0", ICON_COLORS[tone])}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
