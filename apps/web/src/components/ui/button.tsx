import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[8px]",
    "text-sm font-semibold transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
    "focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ].join(" "),
  {
    variants: {
      variant: {
        primary: "bg-[var(--accent)] text-[var(--text-on-accent)] hover:bg-[var(--accent-hover)]",
        secondary:
          "border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] hover:border-[var(--border-hover)]",
        ghost:
          "border border-transparent bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text)]",
        danger: "bg-[var(--danger)] text-[var(--text-on-accent)] hover:opacity-90",
        dangerOutline:
          "border border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)] hover:border-[var(--danger)]",
        link: "rounded-[4px] font-medium text-[var(--accent)] underline-offset-4 hover:underline",
      },
      size: {
        /* Consistent 40px height across all buttons, inputs, and dropdowns */
        sm: "h-10 px-3.5 text-sm",
        md: "h-10 px-4 text-sm",
        lg: "h-10 px-5 text-sm",
        icon: "h-10 w-10 p-0",
      },
    },
    compoundVariants: [
      {
        variant: "link",
        className: "h-auto px-0 py-0 align-baseline inline",
      },
    ],
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
  children?: ReactNode;
}

export function Button({
  className,
  variant,
  size,
  loading = false,
  disabled,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}
