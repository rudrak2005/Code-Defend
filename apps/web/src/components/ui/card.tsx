import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type CardVariant = "info" | "action" | "stat";

const VARIANT_CLASSES: Record<CardVariant, string> = {
  info: "bg-[var(--surface)] border-[var(--border)]",
  action: "bg-[var(--surface-raised)] border-[var(--border)]",
  stat: "bg-[var(--surface)] border-[var(--border)]",
};

export interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: CardVariant;
  interactive?: boolean;
}

/**
 * Unified Card primitive with strictly 3 variants: info, action, and stat.
 * Radius 12px, padding 24px (16px on mobile), 1px border, no heavy shadow.
 */
export function Card({ className, variant = "info", interactive = false, ...props }: CardProps) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-[12px] border p-4 sm:p-6",
        VARIANT_CLASSES[variant],
        interactive ? "cursor-pointer transition-colors hover:border-[var(--border-hover)]" : "",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mb-4 flex flex-wrap items-start justify-between gap-4", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("cd-h3 text-[var(--text)]", className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-sm text-[var(--text-muted)]", className)} {...props} />;
}
