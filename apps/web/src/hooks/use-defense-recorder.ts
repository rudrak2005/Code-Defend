"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  computeExtendedDuration,
  computeWaveformBars,
  DEFAULT_RECORDING_DURATION_SEC,
  encodePcm16Wav,
  MAX_AUDIO_BITRATE_BPS,
  negotiateAudioMimeType,
  trimSilenceFrames,
  VAD_SAMPLE_RATE,
} from "@/lib/audio/recorder-utils";

export interface RecordedDefenseAudio {
  audioBlob: Blob;
  audioUrl: string;
  mimeType: string;
  durationSec: number;
  originalBytes: number;
  trimmedBytes: number;
  reductionRatio: number;
}

const IDLE_BARS = Array.from({ length: 24 }, () => 0.08);

export function useDefenseRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [maxDurationSec, setMaxDurationSec] = useState(DEFAULT_RECORDING_DURATION_SEC);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [waveformBars, setWaveformBars] = useState<number[]>(IDLE_BARS);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recordedAudio, setRecordedAudio] = useState<RecordedDefenseAudio | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const maxDurationRef = useRef(DEFAULT_RECORDING_DURATION_SEC);
  const startedAtRef = useRef(0);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    maxDurationRef.current = maxDurationSec;
  }, [maxDurationSec]);

  const cleanupHardware = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setWaveformBars(IDLE_BARS);
  }, []);

  useEffect(() => {
    return () => {
      cleanupHardware();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, [cleanupHardware]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    setIsRecording(false);
  }, []);

  const extendDuration = useCallback(() => {
    setMaxDurationSec((prev) => computeExtendedDuration(prev));
  }, []);

  const clearRecording = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setRecordedAudio(null);
    setElapsedSec(0);
    setError(null);
  }, []);

  /**
   * Must be called directly from a user click handler so Safari unlocks AudioContext.
   */
  const startRecording = useCallback(async (): Promise<void> => {
    setError(null);
    setPermissionDenied(false);
    clearRecording();

    const negotiatedMime = negotiateAudioMimeType();
    setMimeType(negotiatedMime);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPermissionDenied(true);
      setError("Microphone API is unavailable in this browser. Switch to Text Mode below.");
      return;
    }

    try {
      // Unlock AudioContext synchronously inside user click gesture (Safari requirement).
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const audioCtx = AudioCtxCtor ? new AudioCtxCtor() : null;
      if (audioCtx) {
        audioCtxRef.current = audioCtx;
        if (audioCtx.state === "suspended") {
          await audioCtx.resume();
        }
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      if (audioCtx) {
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const timeData = new Uint8Array(analyser.frequencyBinCount);

        const tickWaveform = (): void => {
          analyser.getByteTimeDomainData(timeData);
          setWaveformBars(computeWaveformBars(timeData, 24));
          rafRef.current = requestAnimationFrame(tickWaveform);
        };
        rafRef.current = requestAnimationFrame(tickWaveform);
      }

      const options: MediaRecorderOptions = {
        audioBitsPerSecond: MAX_AUDIO_BITRATE_BPS,
      };
      if (negotiatedMime) {
        options.mimeType = negotiatedMime;
      }

      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const finalMime = negotiatedMime ?? (recorder.mimeType || "audio/webm");
        const rawBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        const activeAudioCtx = audioCtxRef.current;

        void (async () => {
          let finalBlob = rawBlob;
          let outputMime = finalMime;
          let reductionRatio = 0;

          try {
            if (activeAudioCtx && typeof OfflineAudioContext !== "undefined") {
              const arrayBuf = await rawBlob.arrayBuffer();
              const decoded = await activeAudioCtx.decodeAudioData(arrayBuf.slice(0));
              const mono = decoded.getChannelData(0);
              const trimmed = trimSilenceFrames(mono, {
                frameSize: Math.max(160, Math.round(decoded.sampleRate * 0.03)),
              });

              if (trimmed.trimmedSampleCount > 0 && trimmed.reductionRatio > 0.05) {
                // Downsample to 16kHz PCM16 WAV when trimming removed meaningful silence.
                const offline = new OfflineAudioContext(
                  1,
                  Math.max(
                    1,
                    Math.ceil((trimmed.trimmedSampleCount * VAD_SAMPLE_RATE) / decoded.sampleRate),
                  ),
                  VAD_SAMPLE_RATE,
                );
                const srcBuf = offline.createBuffer(
                  1,
                  trimmed.trimmedSampleCount,
                  decoded.sampleRate,
                );
                srcBuf.copyToChannel(trimmed.trimmedSamples as Float32Array<ArrayBuffer>, 0);
                const srcNode = offline.createBufferSource();
                srcNode.buffer = srcBuf;
                srcNode.connect(offline.destination);
                srcNode.start(0);
                const rendered = await offline.startRendering();
                finalBlob = encodePcm16Wav(rendered.getChannelData(0), VAD_SAMPLE_RATE);
                outputMime = "audio/wav";
                reductionRatio = trimmed.reductionRatio;
              }
            }
          } catch {
            // Keep original encoded blob if browser decodeAudioData rejects a container format.
          } finally {
            cleanupHardware();
          }

          const url = URL.createObjectURL(finalBlob);
          audioUrlRef.current = url;
          setRecordedAudio({
            audioBlob: finalBlob,
            audioUrl: url,
            mimeType: outputMime,
            durationSec,
            originalBytes: rawBlob.size,
            trimmedBytes: finalBlob.size,
            reductionRatio,
          });
        })();
      };

      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= maxDurationRef.current) {
          stopRecording();
        }
      }, 250);
    } catch (err) {
      cleanupHardware();
      const name = err instanceof Error ? err.name : "";
      if (
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        name === "NotFoundError"
      ) {
        setPermissionDenied(true);
        setError("Microphone permission denied or missing. Please use Text Defense Mode.");
      } else {
        setError(err instanceof Error ? err.message : "Unable to start audio recording.");
      }
      setIsRecording(false);
    }
  }, [cleanupHardware, clearRecording, stopRecording]);

  const remainingSec = Math.max(0, maxDurationSec - elapsedSec);

  return {
    isRecording,
    maxDurationSec,
    elapsedSec,
    remainingSec,
    mimeType,
    waveformBars,
    permissionDenied,
    error,
    recordedAudio,
    startRecording,
    stopRecording,
    extendDuration,
    clearRecording,
  };
}
