"use client";

import { AlertTriangle, CheckCircle2, Clock, Loader2, Mic, Square, Zap } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  computeExtendedCurveballDuration,
  computeRemainingCurveballSec,
  CURVEBALL_EXTENDED_DURATION_SEC,
  extractHighlightedSnippet,
  type CurveballSessionState,
} from "@/lib/defense/curveball-session";
import { MAX_AUDIO_BITRATE_BPS, negotiateAudioMimeType } from "@/lib/audio/recorder-utils";

export interface CurveballModalProps {
  session: CurveballSessionState;
  astVocabularyTerms?: string[];
  onStateChange: (next: CurveballSessionState) => void;
  onSubmit: (finalState: CurveballSessionState) => void;
}

export function CurveballModal({
  session,
  astVocabularyTerms = [],
  onStateChange,
  onSubmit,
}: CurveballModalProps) {
  const [remainingSec, setRemainingSec] = useState(() =>
    computeRemainingCurveballSec(session.revealedAtMs, session.maxDurationSec),
  );
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<"text" | "voice">(session.curveballMode);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const snippet = useMemo(
    () =>
      extractHighlightedSnippet(
        session.sliceCode,
        session.sliceStartLine,
        session.curveball.line_ref,
        3,
      ),
    [session.sliceCode, session.sliceStartLine, session.curveball.line_ref],
  );

  // Auto-focus answer input for fast 15-second keyboard response.
  useEffect(() => {
    if (mode === "text") {
      textareaRef.current?.focus();
    }
  }, [mode]);

  // Refresh-proof countdown derived from original reveal timestamp.
  useEffect(() => {
    const tick = (): void => {
      setRemainingSec(computeRemainingCurveballSec(session.revealedAtMs, session.maxDurationSec));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [session.revealedAtMs, session.maxDurationSec]);

  // Soft, non-punitive tab-switch detection.
  useEffect(() => {
    const handleVisibilityChange = (): void => {
      if (document.hidden) {
        onStateChange({
          ...session,
          tabSwitchCount: session.tabSwitchCount + 1,
        });
        setWarningMessage(
          "Tab switch noted — explain in your own words (soft, non-punitive signal).",
        );
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [onStateChange, session]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startVoiceClip(): Promise<void> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMode("text");
      setWarningMessage("Microphone unavailable — quick 2-line Text Mode enabled.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = negotiateAudioMimeType();
      const opts: MediaRecorderOptions = { audioBitsPerSecond: MAX_AUDIO_BITRATE_BPS };
      if (mime) opts.mimeType = mime;
      const recorder = new MediaRecorder(stream, opts);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalMime = mime ?? (recorder.mimeType || "audio/webm");
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        void (async () => {
          setIsTranscribing(true);
          try {
            const form = new FormData();
            form.set("audio", blob, "curveball-audio");
            form.set("provider", "gemini");
            form.set("vocabularyTerms", JSON.stringify(astVocabularyTerms));
            const res = await fetch("/api/v1/defend/transcribe", { method: "POST", body: form });
            if (!res.ok) {
              throw new Error(`STT failed (${res.status})`);
            }
            const data = (await res.json()) as { transcript?: string };
            if (data.transcript) {
              onStateChange({
                ...session,
                curveballMode: "voice",
                curveballAnswer: data.transcript,
              });
            }
          } catch {
            setWarningMessage("Quick voice transcription unavailable — type 1–2 lines below.");
            setMode("text");
          } finally {
            setIsTranscribing(false);
          }
        })();
      };

      recorder.start(250);
      setIsRecording(true);
    } catch {
      setMode("text");
      setWarningMessage("Microphone permission denied — type 1–2 lines below.");
    }
  }

  function stopVoiceClip(): void {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  const isUrgent = remainingSec <= 5;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="curveball-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-amber-700/70 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Zap className="h-4 w-4" />
              <span>LIVE 15-SECOND AST CURVEBALL</span>
              <span className="rounded bg-emerald-950/70 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {session.revealLatencyMs} ms reveal
              </span>
            </div>
            <h2 id="curveball-modal-title" className="mt-1 text-lg font-bold text-zinc-100">
              Quick counterfactual check on <code>L{session.curveball.line_ref}</code>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-base font-bold ${
                isUrgent
                  ? "border-red-600/80 bg-red-950/50 text-red-300"
                  : "border-amber-700/60 bg-amber-950/40 text-amber-200"
              }`}
              aria-live="polite"
            >
              <Clock className="h-4 w-4" />
              {remainingSec}s
            </span>
            {session.maxDurationSec < CURVEBALL_EXTENDED_DURATION_SEC ? (
              <button
                type="button"
                onClick={() =>
                  onStateChange({
                    ...session,
                    maxDurationSec: computeExtendedCurveballDuration(session.maxDurationSec),
                  })
                }
                className="cursor-pointer rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-900"
              >
                +15s (WCAG)
              </button>
            ) : null}
          </div>
        </div>

        <p className="mt-4 text-sm font-medium text-zinc-100">
          {session.curveball.counterfactual_question}
        </p>

        {snippet.length > 0 ? (
          <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--border)] bg-zinc-900/70 p-3 font-mono text-xs">
            <div className="mb-1.5 text-[10px] text-[var(--muted-foreground)]">
              {session.sliceFilePath}
            </div>
            {snippet.map((line) => (
              <div
                key={line.lineNumber}
                className={`flex gap-3 rounded px-2 py-0.5 whitespace-pre ${
                  line.isHighlighted
                    ? "border-l-2 border-amber-400 bg-amber-500/20 text-amber-100"
                    : "text-zinc-400"
                }`}
              >
                <span className="w-8 shrink-0 select-none text-right opacity-70">
                  {line.lineNumber}
                </span>
                <span>{line.text || " "}</span>
              </div>
            ))}
          </div>
        ) : null}

        {warningMessage ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{warningMessage}</span>
          </div>
        ) : null}

        <div className="mt-4 flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode("text")}
            className={`cursor-pointer rounded-md border px-2.5 py-1 ${
              mode === "text"
                ? "border-[var(--primary)] bg-emerald-950/40 text-emerald-300"
                : "border-[var(--border)] text-zinc-400"
            }`}
          >
            Quick 2-Line Text
          </button>
          <button
            type="button"
            onClick={() => setMode("voice")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 ${
              mode === "voice"
                ? "border-[var(--primary)] bg-emerald-950/40 text-emerald-300"
                : "border-[var(--border)] text-zinc-400"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Quick Voice
          </button>
        </div>

        {mode === "voice" ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-zinc-900/50 p-3">
            {isRecording ? (
              <button
                type="button"
                onClick={stopVoiceClip}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Square className="h-3.5 w-3.5" />
                Stop & Transcribe
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startVoiceClip()}
                disabled={isTranscribing}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
              >
                {isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
                {isTranscribing ? "Transcribing..." : "Record Curveball Answer"}
              </button>
            )}
            <span className="text-xs text-[var(--muted-foreground)]">
              You can edit the transcript below before submitting.
            </span>
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          rows={3}
          value={session.curveballAnswer}
          onPaste={() => {
            onStateChange({
              ...session,
              pasteCount: session.pasteCount + 1,
            });
            setWarningMessage(
              "Paste detected — a quick answer in your own words is best (non-punitive).",
            );
          }}
          onChange={(e) =>
            onStateChange({
              ...session,
              curveballMode: mode,
              curveballAnswer: e.target.value,
            })
          }
          placeholder="Answer in 1–2 lines (English or Hinglish) — what breaks first if this line changes?"
          className="mt-3 w-full rounded-lg border border-[var(--border)] bg-zinc-900 p-3 text-sm text-zinc-100 outline-none focus:border-amber-400"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--muted-foreground)]">
            Refresh-locked via <code>sessionStorage</code> · Soft integrity signals only (never
            auto-fails).
          </span>
          <button
            type="button"
            disabled={session.curveballAnswer.trim().length === 0}
            onClick={() =>
              onSubmit({
                ...session,
                stage: "ready_for_grading",
                completedAtMs: Date.now(),
              })
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            Submit Curveball for Grading
          </button>
        </div>
      </div>
    </div>
  );
}
