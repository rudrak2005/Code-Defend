"use client";

import { CheckCircle2, Clock, Pause, Play, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

export interface TranscriptEditorPanelProps {
  initialTranscript: string;
  provider: string;
  model: string;
  vocabularyHints: string[];
  latencyMs: number;
  audioBytes: number;
  windowSeconds?: number;
  onConfirm: (finalTranscript: string) => void;
  onBack?: () => void;
}

export function TranscriptEditorPanel({
  initialTranscript,
  provider,
  model,
  vocabularyHints,
  latencyMs,
  audioBytes,
  windowSeconds = 10,
  onConfirm,
  onBack,
}: TranscriptEditorPanelProps) {
  const [draft, setDraft] = useState(initialTranscript);
  const [secondsLeft, setSecondsLeft] = useState(windowSeconds);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setDraft(initialTranscript);
    setSecondsLeft(windowSeconds);
    setPaused(false);
  }, [initialTranscript, windowSeconds]);

  useEffect(() => {
    if (paused || secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [paused, secondsLeft]);

  const kb = Math.max(1, Math.round(audioBytes / 1024));

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-emerald-800/60 bg-emerald-950/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
          <Sparkles className="h-4 w-4" />
          <span>10-Second Editable Transcript (Fix Technical Terms)</span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-zinc-900 px-2 py-1 font-mono text-zinc-200"
            aria-live="polite"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--primary)]" />
            {secondsLeft}s
          </span>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border)] bg-zinc-900 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] text-zinc-300">
        <span className="rounded bg-zinc-800 px-2 py-0.5">
          {provider} · <code>{model}</code>
        </span>
        <span className="rounded bg-zinc-800 px-2 py-0.5">{latencyMs} ms</span>
        <span className="rounded bg-zinc-800 px-2 py-0.5">{kb} KB audio</span>
      </div>

      {vocabularyHints.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[var(--muted-foreground)]">AST hints biased:</span>
          {vocabularyHints.slice(0, 8).map((term) => (
            <code
              key={term}
              className="rounded border border-[var(--border)] bg-zinc-900 px-1.5 py-0.5 text-emerald-300"
            >
              {term}
            </code>
          ))}
        </div>
      ) : null}

      <label className="block text-xs text-[var(--muted-foreground)]">
        Transcript (English / Hinglish — editing pauses the countdown automatically)
        <textarea
          rows={4}
          value={draft}
          onChange={(e) => {
            setPaused(true);
            setDraft(e.target.value);
          }}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-zinc-950 p-3 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-foreground)]">
          Zero audio saved · Only your confirmed text passes to the curveball & rubric judge.
        </p>
        <div className="flex items-center gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer rounded-md border border-[var(--border)] px-3 py-1.5 text-xs text-zinc-300 hover:bg-[var(--muted)]"
            >
              Re-record
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onConfirm(draft.trim())}
            disabled={draft.trim().length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirm & Continue to Curveball
          </button>
        </div>
      </div>
    </div>
  );
}
