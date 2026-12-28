"use client";

import { CheckCircle2, Mic, MicOff, Square, Type } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface MicTestPanelProps {
  onChooseText: () => void;
}

export function MicTestPanel({ onChooseText }: MicTestPanelProps) {
  const [testing, setTesting] = useState(false);
  const [level, setLevel] = useState(0);
  const [heardSound, setHeardSound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopTest = (): void => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    setTesting(false);
  };

  useEffect(() => {
    return () => stopTest();
  }, []);

  async function startTest(): Promise<void> {
    setError(null);
    setHeardSound(false);
    setLevel(0);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Your browser cannot access a microphone here. Click 'Answer by text' to type your explanation instead.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      setTesting(true);

      const tick = (): void => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] ?? 0;
        const avg = sum / data.length;
        const normalized = Math.min(100, Math.round((avg / 90) * 100));
        setLevel(normalized);
        if (normalized >= 15) setHeardSound(true);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      stopTest();
      setError(
        "Microphone access was blocked. Allow microphone access in your browser address bar, or click 'Answer by text'.",
      );
    }
  }

  return (
    <Card variant="info">
      <h3 className="cd-h3 text-[var(--text)]">Before the timer starts</h3>
      <ul className="cd-body mt-3 list-disc space-y-1.5 pl-5 text-[var(--text-muted)]">
        <li>You get 60 seconds to answer the 3 questions (plus 15 seconds for 1 follow-up).</li>
        <li>English and Hinglish are both graded equally — focus on how the code works.</li>
        <li>Voice recordings are never saved. You can also type your answer with no penalty.</li>
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {testing ? (
          <Button variant="secondary" onClick={stopTest}>
            <Square
              className="h-4 w-4 text-[var(--danger)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Stop mic test</span>
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => void startTest()}>
            <Mic
              className="h-4 w-4 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Test mic</span>
          </Button>
        )}

        <Button variant="secondary" onClick={onChooseText}>
          <Type
            className="h-4 w-4 text-[var(--text-muted)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>Answer by text</span>
        </Button>
      </div>

      {testing ? (
        <div className="mt-4 space-y-2" aria-live="polite">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-raised)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-75"
              style={{ width: `${Math.max(4, level)}%` }}
            />
          </div>
          <p className="cd-caption flex items-center gap-1.5">
            {heardSound ? (
              <>
                <CheckCircle2
                  className="h-4 w-4 text-[var(--accent)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-[var(--accent)]">Mic looks good — we can hear you.</span>
              </>
            ) : (
              <span>Say a quick hello to check your volume bar.</span>
            )}
          </p>
        </div>
      ) : null}

      {!testing && heardSound && !error ? (
        <StatusAlert tone="success" className="mt-4">
          Microphone check passed. You&apos;re ready to start whenever you want.
        </StatusAlert>
      ) : null}

      {error ? (
        <StatusAlert tone="warning" className="mt-4">
          <div className="flex items-start gap-2">
            <MicOff className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </div>
        </StatusAlert>
      ) : null}
    </Card>
  );
}
