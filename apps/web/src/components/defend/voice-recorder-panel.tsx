"use client";

import { Clock, Mic, RotateCcw, Square, Type } from "lucide-react";
import { useState } from "react";
import { useDefenseRecorder } from "@/hooks/use-defense-recorder";
import { EXTENDED_RECORDING_DURATION_SEC, formatCountdown } from "@/lib/audio/recorder-utils";

export interface VoiceRecorderPanelProps {
  onAudioReady?: (blob: Blob, mimeType: string) => void;
  onTextAnswerChange?: (text: string) => void;
}

export function VoiceRecorderPanel({ onAudioReady, onTextAnswerChange }: VoiceRecorderPanelProps) {
  const recorder = useDefenseRecorder();
  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [textAnswer, setTextAnswer] = useState("");

  const activeMode = recorder.permissionDenied ? "text" : mode;

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Record Your 60-Second Defense</h3>
          <p className="text-xs text-[var(--muted-foreground)]">
            Hinglish / Indian English accepted · Voice audio is silence-trimmed locally and never
            stored on our servers.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("voice")}
            disabled={recorder.permissionDenied}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition disabled:opacity-40 ${
              activeMode === "voice"
                ? "bg-[var(--card)] text-[var(--primary)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Voice
          </button>
          <button
            type="button"
            onClick={() => setMode("text")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
              activeMode === "text"
                ? "bg-[var(--card)] text-[var(--primary)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            <Type className="h-3.5 w-3.5" />
            Text
          </button>
        </div>
      </div>

      {recorder.error ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
        >
          {recorder.error}
        </div>
      ) : null}

      {activeMode === "voice" ? (
        <div className="space-y-4">
          <div className="flex h-16 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-zinc-950 px-4">
            {recorder.waveformBars.map((height, idx) => (
              <div
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-75 ${
                  recorder.isRecording ? "bg-[var(--primary)]" : "bg-zinc-700"
                }`}
                style={{ height: `${Math.round(height * 48)}px` }}
                aria-hidden="true"
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex items-center gap-2 font-mono text-lg font-semibold"
              aria-live="polite"
            >
              <Clock className="h-4 w-4 text-[var(--primary)]" />
              <span>{formatCountdown(recorder.remainingSec)}</span>
              <span className="text-xs font-normal text-[var(--muted-foreground)]">
                / {formatCountdown(recorder.maxDurationSec)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {recorder.maxDurationSec < EXTENDED_RECORDING_DURATION_SEC ? (
                <button
                  type="button"
                  onClick={recorder.extendDuration}
                  className="cursor-pointer rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-[var(--muted)]"
                >
                  Extend +60s (Accessibility)
                </button>
              ) : (
                <span className="rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-2.5 py-1.5 text-xs text-emerald-300">
                  120s Accessibility Mode
                </span>
              )}

              {recorder.isRecording ? (
                <button
                  type="button"
                  onClick={recorder.stopRecording}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
                >
                  <Square className="h-4 w-4" />
                  Stop Recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void recorder.startRecording()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
                >
                  <Mic className="h-4 w-4" />
                  Start Recording
                </button>
              )}
            </div>
          </div>

          {recorder.recordedAudio ? (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-300">
                  Recorded {recorder.recordedAudio.durationSec}s ·{" "}
                  <code>{recorder.recordedAudio.mimeType}</code>
                </span>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-200">
                    VAD Trimmed: {Math.round(recorder.recordedAudio.reductionRatio * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={recorder.clearRecording}
                    className="inline-flex cursor-pointer items-center gap-1 text-zinc-300 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Re-record
                  </button>
                </div>
              </div>
              <audio controls src={recorder.recordedAudio.audioUrl} className="w-full" />
              {onAudioReady ? (
                <button
                  type="button"
                  onClick={() => {
                    if (recorder.recordedAudio) {
                      onAudioReady(
                        recorder.recordedAudio.audioBlob,
                        recorder.recordedAudio.mimeType,
                      );
                    }
                  }}
                  className="mt-2 inline-flex cursor-pointer items-center rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)]"
                >
                  Continue with Recording
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <textarea
            rows={5}
            value={textAnswer}
            onChange={(e) => {
              setTextAnswer(e.target.value);
              onTextAnswerChange?.(e.target.value);
            }}
            placeholder="Explain WHY this logic exists, what happens on null/error inputs, and any security tradeoffs (English or Hinglish)..."
            className="w-full rounded-lg border border-[var(--border)] bg-zinc-950 p-3 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
          />
          <p className="text-xs text-[var(--muted-foreground)]">
            Equal-prestige Text Mode — graded strictly on engineering accuracy.
          </p>
        </div>
      )}
    </section>
  );
}
