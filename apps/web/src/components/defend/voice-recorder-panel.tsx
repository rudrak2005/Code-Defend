"use client";

import { Check, Clock, Mic, RotateCcw, Square, Type } from "lucide-react";
import { useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldInputClass, fieldTextareaClass } from "@/components/ui/field";
import { useDefenseRecorder } from "@/hooks/use-defense-recorder";
import { loadByokKey } from "@/lib/byok/key-store";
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
  preferredMode?: "voice" | "text";
  offlineMode?: boolean;
  onModeChange?: (mode: "voice" | "text") => void;
  onDefenseConfirmed?: (payload: ConfirmedDefenseResponse) => void;
  onAudioReady?: (blob: Blob, mimeType: string) => void;
  onTextAnswerChange?: (text: string) => void;
}

export function VoiceRecorderPanel({
  astVocabularyTerms = [],
  preferredMode,
  offlineMode = false,
  onModeChange,
  onDefenseConfirmed,
  onAudioReady,
  onTextAnswerChange,
}: VoiceRecorderPanelProps) {
  const recorder = useDefenseRecorder();
  const [internalMode, setInternalMode] = useState<"voice" | "text">(
    offlineMode ? "text" : (preferredMode ?? "voice"),
  );
  const mode = offlineMode ? "text" : (preferredMode ?? internalMode);
  const setMode = (next: "voice" | "text"): void => {
    if (offlineMode && next === "voice") return;
    setInternalMode(next);
    onModeChange?.(next);
  };
  const [textAnswer, setTextAnswer] = useState("");
  const [sttProvider, setSttProvider] = useState<"gemini" | "openai">("gemini");
  const [transcribing, setTranscribing] = useState(false);
  const [sttError, setSttError] = useState<string | null>(null);
  const [sttResult, setSttResult] = useState<TranscribeApiResponse | null>(null);

  const activeMode = offlineMode || recorder.permissionDenied ? "text" : mode;

  async function handleTranscribe(): Promise<void> {
    if (!recorder.recordedAudio || offlineMode) return;
    setTranscribing(true);
    setSttError(null);
    setSttResult(null);

    try {
      const form = new FormData();
      form.set("audio", recorder.recordedAudio.audioBlob, "defense-audio");
      form.set("provider", sttProvider);
      form.set("vocabularyTerms", JSON.stringify(astVocabularyTerms));

      const byokKey = await loadByokKey(sttProvider);
      const headers: Record<string, string> = {};
      if (byokKey) {
        headers["X-BYOK-Key"] = byokKey;
      }

      const res = await fetch("/api/v1/defend/transcribe", {
        method: "POST",
        headers,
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
    <Card variant="action">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="cd-h3 text-[var(--text)]">Explain your code</h3>
          <p className="cd-body mt-1 text-[var(--text-muted)]">
            Speak or type in English or Hinglish. Your recording is never saved on our servers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeMode === "voice" ? (
            <select
              aria-label="Speech-to-text provider"
              value={sttProvider}
              onChange={(e) => setSttProvider(e.target.value as "gemini" | "openai")}
              className={`${fieldInputClass} w-auto`}
            >
              <option value="gemini">Gemini (default)</option>
              <option value="openai">OpenAI (optional voice key)</option>
            </select>
          ) : null}

          <div className="flex items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-1 text-sm">
            <button
              type="button"
              onClick={() => setMode("voice")}
              disabled={offlineMode || recorder.permissionDenied}
              title={
                offlineMode
                  ? "Cloud voice transcription is disabled in offline Ollama mode"
                  : undefined
              }
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                activeMode === "voice"
                  ? "bg-[var(--surface-raised)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Voice</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("text")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 transition-colors ${
                activeMode === "text"
                  ? "bg-[var(--surface-raised)] text-[var(--accent)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <Type className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Text</span>
            </button>
          </div>
        </div>
      </div>

      {recorder.error ? (
        <StatusAlert tone="warning" className="mb-4">
          {recorder.error}
        </StatusAlert>
      ) : null}

      {activeMode === "voice" ? (
        <div className="space-y-4">
          <div className="flex h-16 items-center justify-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-4">
            {recorder.waveformBars.map((height, idx) => (
              <div
                key={idx}
                className="w-1.5 rounded-full transition-all duration-75"
                style={{
                  height: `${Math.round(height * 48)}px`,
                  backgroundColor: recorder.isRecording ? "var(--accent)" : "var(--border)",
                }}
                aria-hidden="true"
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex items-center gap-2 font-mono text-lg font-semibold text-[var(--text)]"
              aria-live="polite"
            >
              <Clock
                className="h-4 w-4 text-[var(--text-muted)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{formatCountdown(recorder.remainingSec)}</span>
              <span className="text-sm font-normal text-[var(--text-muted)]">
                / {formatCountdown(recorder.maxDurationSec)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {recorder.maxDurationSec < EXTENDED_RECORDING_DURATION_SEC ? (
                <Button variant="secondary" onClick={recorder.extendDuration}>
                  Need more time? +60s
                </Button>
              ) : (
                <span className="text-xs font-medium text-[var(--accent)]">
                  2-min timer enabled
                </span>
              )}

              {recorder.isRecording ? (
                <Button variant="danger" onClick={recorder.stopRecording}>
                  <Square className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Stop recording</span>
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    setSttResult(null);
                    setSttError(null);
                    void recorder.startRecording();
                  }}
                >
                  <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Start recording</span>
                </Button>
              )}
            </div>
          </div>

          {recorder.recordedAudio ? (
            <div className="space-y-3 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-[var(--accent)]">
                  Recorded {recorder.recordedAudio.durationSec}s
                </span>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSttResult(null);
                    setSttError(null);
                    recorder.clearRecording();
                  }}
                >
                  <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Re-record</span>
                </Button>
              </div>
              <audio controls src={recorder.recordedAudio.audioUrl} className="w-full" />

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  loading={transcribing}
                  onClick={() => void handleTranscribe()}
                >
                  <span>{transcribing ? "Transcribing..." : "Transcribe answer"}</span>
                </Button>
              </div>

              {sttError ? (
                <StatusAlert tone="error">
                  {sttError} To fix this, add a Gemini key in Settings or switch to the Text tab to
                  type your answer.
                </StatusAlert>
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
            placeholder="Explain why this logic exists, what happens on null or error inputs, and any security tradeoffs (English or Hinglish)..."
            className={fieldTextareaClass}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="cd-caption">Typing is graded the exact same way as voice.</p>
            {onDefenseConfirmed ? (
              <Button
                variant="primary"
                disabled={textAnswer.trim().length === 0}
                onClick={() =>
                  onDefenseConfirmed({
                    mode: "text",
                    transcript: textAnswer.trim(),
                  })
                }
              >
                <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Submit and see follow-up</span>
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </Card>
  );
}
