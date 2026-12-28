"use client";

import { Check, Clock, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fieldTextareaClass } from "@/components/ui/field";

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

  return (
    <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--text)]">Review your transcript</span>

        <div className="flex items-center gap-2 text-sm">
          <span
            className="inline-flex items-center gap-1.5 font-mono text-[var(--text)]"
            aria-live="polite"
          >
            <Clock
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {secondsLeft}s
          </span>
          <Button variant="secondary" onClick={() => setPaused((p) => !p)}>
            {paused ? (
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Pause className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{paused ? "Resume" : "Pause"}</span>
          </Button>
        </div>
      </div>

      <label className="block text-sm text-[var(--text-muted)]">
        Fix any misheard words before submitting (editing pauses the timer).
        <textarea
          rows={4}
          value={draft}
          onChange={(e) => {
            setPaused(true);
            setDraft(e.target.value);
          }}
          className={`${fieldTextareaClass} mt-2`}
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="cd-caption">Your audio is not saved — only this text is used.</p>
        <div className="flex items-center gap-2">
          {onBack ? (
            <Button variant="secondary" onClick={onBack}>
              Re-record
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={() => onConfirm(draft.trim())}
            disabled={draft.trim().length === 0}
          >
            <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Submit and see follow-up</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
