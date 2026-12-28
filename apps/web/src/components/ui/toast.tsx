"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => undefined,
});

let nextToastId = 1;

const TONE_BORDER: Record<ToastTone, string> = {
  success: "border-[var(--accent)]",
  error: "border-[var(--danger)]",
  warning: "border-[var(--warning)]",
  info: "border-[var(--border)]",
};

const TONE_COLOR: Record<ToastTone, string> = {
  success: "text-[var(--accent)]",
  error: "text-[var(--danger)]",
  warning: "text-[var(--warning)]",
  info: "text-[var(--text-muted)]",
};

const TONE_ICON: Record<ToastTone, typeof Info> = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number): void => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = "info"): void => {
      const id = nextToastId++;
      setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), 3500);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {items.map((item) => {
          const Icon = TONE_ICON[item.tone];
          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto flex items-center gap-3 rounded-[8px] border bg-[var(--surface-raised)] px-4 py-3 text-sm text-[var(--text)]",
                TONE_BORDER[item.tone],
              )}
            >
              <Icon
                className={cn("h-4 w-4 shrink-0", TONE_COLOR[item.tone])}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">{item.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                title="Dismiss"
                onClick={() => dismiss(item.id)}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
