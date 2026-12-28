"use client";

import { Check, Clock, Mic, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fieldTextareaClass } from "@/components/ui/field";
import {
  computeExtendedCurveballDuration,
  computeRemainingCurveballSec,
  CURVEBALL_EXTENDED_DURATION_SEC,
  extractHighlightedSnippet,
  type CurveballSessionState,
} from "@/lib/defense/curveball-session";
import { loadByokKey } from "@/lib/byok/key-store";
import { MAX_AUDIO_BITRATE_BPS, negotiateAudioMimeType } from "@/lib/audio/recorder-utils";

export interface CurveballModalProps {
  session: CurveballSessionState;
  astVocabularyTerms?: string[];
  offlineMode?: boolean;
  onStateChange: (next: CurveballSessionState) => void;
  onSubmit: (finalState: CurveballSessionState) => void;
}

export function CurveballModal({
  session,
  astVocabularyTerms = [],
  offlineMode = false,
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
            const byokKey = await loadByokKey("gemini");
            const headers: Record<string, string> = {};
            if (byokKey) headers["X-BYOK-Key"] = byokKey;
            const res = await fetch("/api/v1/defend/transcribe", {
              method: "POST",
              headers,
              body: form,
            });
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="curveball-modal-title"
    >
      <div className="w-full max-w-2xl rounded-[12px] border border-[var(--warning-border)] bg-[var(--surface)] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <div>
            <p className="text-xs font-medium text-[var(--warning)]">Quick follow-up question</p>
            <h2 id="curveball-modal-title" className="cd-h2 mt-1 text-[var(--text)]">
              What happens if <code>Line {session.curveball.line_ref}</code> changes?
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-10 items-center gap-1.5 rounded-[8px] border px-3 font-mono text-sm font-bold ${
                isUrgent
                  ? "border-[var(--danger-border)] bg-[var(--danger-surface)] text-[var(--danger)]"
                  : "border-[var(--warning-border)] bg-[var(--warning-surface)] text-[var(--warning)]"
              }`}
              aria-live="polite"
            >
              <Clock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {remainingSec}s
            </span>
            {session.maxDurationSec < CURVEBALL_EXTENDED_DURATION_SEC ? (
              <Button
                variant="secondary"
                onClick={() =>
                  onStateChange({
                    ...session,
                    maxDurationSec: computeExtendedCurveballDuration(session.maxDurationSec),
                  })
                }
              >
                +15s
              </Button>
            ) : null}
          </div>
        </div>

        <p className="cd-body mt-4 font-medium text-[var(--text)]">
          {session.curveball.counterfactual_question}
        </p>

        {snippet.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-xs">
            <div className="mb-2 text-xs text-[var(--text-muted)]">{session.sliceFilePath}</div>
            {snippet.map((line) => (
              <div
                key={line.lineNumber}
                className={`flex gap-3 rounded-[4px] px-2 py-0.5 whitespace-pre ${
                  line.isHighlighted
                    ? "border-l-2 border-[var(--warning)] bg-[var(--warning-surface)] text-[var(--text)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                <span className="w-8 shrink-0 select-none text-right opacity-75">
                  {line.lineNumber}
                </span>
                <span>{line.text || " "}</span>
              </div>
            ))}
          </div>
        ) : null}

        {warningMessage ? (
          <StatusAlert tone="warning" className="mt-4">
            {warningMessage}
          </StatusAlert>
        ) : null}

        <div className="mt-4 flex items-center gap-2">
          <Button
            variant={mode === "text" ? "primary" : "secondary"}
            onClick={() => setMode("text")}
          >
            Quick 2-line text
          </Button>
          <Button
            variant={mode === "voice" ? "primary" : "secondary"}
            disabled={offlineMode}
            onClick={() => setMode("voice")}
            title={offlineMode ? "Voice upload is disabled in offline Ollama mode" : undefined}
          >
            <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Quick voice</span>
          </Button>
        </div>

        {mode === "voice" ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-3">
            {isRecording ? (
              <Button variant="danger" onClick={stopVoiceClip}>
                <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Stop and transcribe</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                loading={isTranscribing}
                onClick={() => void startVoiceClip()}
              >
                {!isTranscribing ? (
                  <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                ) : null}
                <span>{isTranscribing ? "Transcribing..." : "Record follow-up"}</span>
              </Button>
            )}
            <span className="cd-caption">You can edit the transcript below before submitting.</span>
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
          className={`${fieldTextareaClass} mt-3`}
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="cd-caption">Your progress is saved if you refresh.</span>
          <Button
            variant="primary"
            disabled={session.curveballAnswer.trim().length === 0}
            onClick={() =>
              onSubmit({
                ...session,
                stage: "ready_for_grading",
                completedAtMs: Date.now(),
              })
            }
          >
            <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Submit follow-up</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
