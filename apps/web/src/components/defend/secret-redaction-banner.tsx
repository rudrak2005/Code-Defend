"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SecretPreviewItem } from "@/lib/defense/diff-auto-detect";

export interface SecretRedactionBannerProps {
  count: number;
  previews: SecretPreviewItem[];
}

export function SecretRedactionBanner({ count, previews }: SecretRedactionBannerProps) {
  const [open, setOpen] = useState(false);

  if (count <= 0) return null;

  const heading =
    count === 1
      ? "1 secret hidden before sending to AI"
      : `${count} secrets hidden before sending to AI`;

  return (
    <div
      role="status"
      className="rounded-[8px] border border-[var(--warning-border)] bg-[var(--warning-surface)] p-4 text-sm text-[var(--text)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-medium">
          <Lock
            className="h-4 w-4 shrink-0 text-[var(--warning)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{heading}</span>
        </div>
        <Button variant="secondary" onClick={() => setOpen((prev) => !prev)}>
          {open ? (
            <>
              <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Hide preview</span>
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Preview</span>
            </>
          )}
        </Button>
      </div>

      {open ? (
        <ul className="mt-3 divide-y divide-[var(--warning-border)] border-t border-[var(--warning-border)] pt-2">
          {previews.map((item, idx) => (
            <li
              key={`${item.rule}-${item.lineNumber}-${idx}`}
              className="flex flex-wrap items-center gap-2 py-2 font-mono text-xs"
            >
              <span className="font-sans font-medium text-[var(--warning)]">
                Line {item.lineNumber}
              </span>
              <span className="font-sans text-[var(--text-muted)]">{item.label}:</span>
              <code className="text-[var(--danger)] line-through">{item.maskedBefore}</code>
              <span aria-hidden="true" className="text-[var(--text-muted)]">
                →
              </span>
              <code className="text-[var(--accent)]">{item.after}</code>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
