"use client";

import { CheckCircle2, Clock, Loader2, Mic, RotateCcw, Sparkles, Square, Type } from "lucide-react";
import { useState } from "react";
import { useDefenseRecorder } from "@/hooks/use-defense-recorder";
import { EXTENDED_RECORDING_DURATION_SEC, formatCountdown } from "@/lib/audio/recorder-utils";
import { TranscriptEditorPanel } from "./transcript-editor-panel";

export interface ConfirmedDefenseResponse {
  mode: "voice" | "text";
  transcript: string;
  provider?: string;
  model?: string;
}

interface TranscribeApiResponse {
  transcript: string;
  provider: string;
  model: string;
  vocabularyHints: string[];
  latencyMs: number;
  audioBytes: number;
}

export interface VoiceRecorderPanelProps {
  astVocabularyTerms?: string[];
  onDefenseConfirmed?: (payload: ConfirmedDefenseResponse) => void;
  onAudioReady?: (blob: Blob, mimeType: string) => void;
  onTextAnswerChange?: (text: string) => void;
}

export function VoiceRecorderPanel({
  astVocabularyTerms = [],
  onDefenseConfirmed,
  onAudioReady,
  onTextAnswerChange,
}: VoiceRecorderPanelProps) {
  const recorder = useDefenseRecorder();
  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [textAnswer, setTextAnswer] = useState("");
  const [sttProvider, setSttProvider] = useState<"gemini" | "openai">("gemini");
  const [transcribing, setTranscribing] = useState(false);
  const [sttError, setSttError] = useState<string | null>(null);
  const [sttResult, setSttResult] = useState<TranscribeApiResponse | null>(null);

  const activeMode = recorder.permissionDenied ? "text" : mode;

  async function handleTranscribe(): Promise<void> {
    if (!recorder.recordedAudio) return;
    setTranscribing(true);
    setSttError(null);
    setSttResult(null);

    try {
      const form = new FormData();
      form.set("audio", recorder.recordedAudio.audioBlob, "defense-audio");
      form.set("provider", sttProvider);
      form.set("vocabularyTerms", JSON.stringify(astVocabularyTerms));

      const res = await fetch("/api/v1/defend/transcribe", {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Transcription failed (${res.status})`);
      }

      const data = (await res.json()) as TranscribeApiResponse;
      setSttResult(data);
      onAudioReady?.(recorder.recordedAudio.audioBlob, recorder.recordedAudio.mimeType);
    } catch (err) {
      setSttError(err instanceof Error ? err.message : "Failed to transcribe recording");
    } finally {
      setTranscribing(false);
    }
  }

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

        <div className="flex flex-wrap items-center gap-2">
          {activeMode === "voice" ? (
            <select
              aria-label="Speech-to-text model"
              value={sttProvider}
              onChange={(e) => setSttProvider(e.target.value as "gemini" | "openai")}
              className="rounded-lg border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-[var(--primary)]"
            >
              <option value="gemini">Gemini 3.5 Transcribe</option>
              <option value="openai">OpenAI gpt-transcribe</option>
            </select>
          ) : null}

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
                  onClick={() => {
                    setSttResult(null);
                    setSttError(null);
                    void recorder.startRecording();
                  }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90"
                >
                  <Mic className="h-4 w-4" />
                  Start Recording
                </button>
              )}
            </div>
          </div>

          {recorder.recordedAudio ? (
            <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4">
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
                    onClick={() => {
                      setSttResult(null);
                      setSttError(null);
                      recorder.clearRecording();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-zinc-300 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Re-record
                  </button>
                </div>
              </div>
              <audio controls src={recorder.recordedAudio.audioUrl} className="w-full" />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTranscribe()}
                  disabled={transcribing}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
                >
                  {transcribing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {transcribing ? "Transcribing..." : "Transcribe with AST Biasing"}
                </button>
                {astVocabularyTerms.length > 0 ? (
                  <span className="text-[11px] text-[var(--muted-foreground)]">
                    Passing {Math.min(astVocabularyTerms.length, 30)} AST identifiers as STT hints
                  </span>
                ) : null}
              </div>

              {sttError ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-800/60 bg-red-950/30 px-3 py-2 text-xs text-red-200"
                >
                  {sttError} — You can switch to equal-prestige Text Mode anytime.
                </div>
              ) : null}

              {sttResult ? (
                <TranscriptEditorPanel
                  initialTranscript={sttResult.transcript}
                  provider={sttResult.provider}
                  model={sttResult.model}
                  vocabularyHints={sttResult.vocabularyHints}
                  latencyMs={sttResult.latencyMs}
                  audioBytes={sttResult.audioBytes}
                  onBack={() => {
                    setSttResult(null);
                    recorder.clearRecording();
                  }}
                  onConfirm={(finalTranscript) =>
                    onDefenseConfirmed?.({
                      mode: "voice",
                      transcript: finalTranscript,
                      provider: sttResult.provider,
                      model: sttResult.model,
                    })
                  }
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--muted-foreground)]">
              Equal-prestige Text Mode — graded strictly on engineering accuracy.
            </p>
            {onDefenseConfirmed ? (
              <button
                type="button"
                disabled={textAnswer.trim().length === 0}
                onClick={() =>
                  onDefenseConfirmed({
                    mode: "text",
                    transcript: textAnswer.trim(),
                  })
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm & Continue to Curveball
              </button>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
