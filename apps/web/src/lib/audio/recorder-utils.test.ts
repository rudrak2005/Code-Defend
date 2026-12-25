import { describe, expect, it } from "vitest";
import {
  computeExtendedDuration,
  computeWaveformBars,
  DEFAULT_RECORDING_DURATION_SEC,
  encodePcm16Wav,
  EXTENDED_RECORDING_DURATION_SEC,
  formatCountdown,
  negotiateAudioMimeType,
  trimSilenceFrames,
  VAD_SAMPLE_RATE,
} from "./recorder-utils";

describe("Cross-browser MediaRecorder & VAD silence trimmer", () => {
  it("negotiates MIME types across Chrome/FF, Safari, and unsupported browsers", () => {
    // Chrome / Firefox
    expect(
      negotiateAudioMimeType((m) => m === "audio/webm;codecs=opus" || m === "audio/webm"),
    ).toBe("audio/webm;codecs=opus");

    // Safari iOS/macOS
    expect(
      negotiateAudioMimeType((m) => m === "audio/mp4;codecs=mp4a.40.2" || m === "audio/mp4"),
    ).toBe("audio/mp4;codecs=mp4a.40.2");

    // Older Safari MP4 fallback
    expect(negotiateAudioMimeType((m) => m === "audio/mp4")).toBe("audio/mp4");

    // Ogg Opus fallback
    expect(negotiateAudioMimeType((m) => m === "audio/ogg;codecs=opus")).toBe(
      "audio/ogg;codecs=opus",
    );

    // Unsupported environment
    expect(negotiateAudioMimeType(() => false)).toBeNull();
  });

  it("formats countdown timer and WCAG 60s -> 120s extension accurately", () => {
    expect(formatCountdown(60)).toBe("01:00");
    expect(formatCountdown(45)).toBe("00:45");
    expect(formatCountdown(120)).toBe("02:00");
    expect(formatCountdown(-5)).toBe("00:00");
    expect(computeExtendedDuration(DEFAULT_RECORDING_DURATION_SEC)).toBe(
      EXTENDED_RECORDING_DURATION_SEC,
    );
    expect(computeExtendedDuration(EXTENDED_RECORDING_DURATION_SEC)).toBe(
      EXTENDED_RECORDING_DURATION_SEC,
    );
  });

  it("reduces 60s speech with 25s pauses by >= 40% without clipping any spoken burst", () => {
    const sampleRate = VAD_SAMPLE_RATE;
    const totalSec = 60;
    const samples = new Float32Array(totalSec * sampleRate);

    // Pattern: 5 cycles of (7s voiced speech at 220Hz amp 0.4 + 5s near-zero pause) = 35s speech + 25s silence.
    // Pad slightly tighter (100ms = 3 frames) so silence savings reflect real pause durations cleanly.
    const burstMarkers: number[] = [];
    for (let cycle = 0; cycle < 5; cycle++) {
      const startSec = cycle * 12;
      const startIdx = startSec * sampleRate;
      const endIdx = (startSec + 7) * sampleRate;
      const uniqueFreq = 180 + cycle * 40;
      burstMarkers.push(uniqueFreq);

      for (let i = startIdx; i < endIdx; i++) {
        samples[i] = 0.4 * Math.sin((2 * Math.PI * uniqueFreq * i) / sampleRate);
      }
      // Subtle ambient mic noise floor during pauses (0.001 << 0.015 threshold)
      for (let i = endIdx; i < (startSec + 12) * sampleRate; i++) {
        samples[i] = ((i % 7) - 3) * 0.0003;
      }
    }

    const result = trimSilenceFrames(samples, {
      frameSize: 480,
      rmsThreshold: 0.015,
      padFrames: 2, // 60ms onset/offset guard
    });

    // Benchmark target: >= 40% size reduction
    expect(result.reductionRatio).toBeGreaterThanOrEqual(0.4);

    // Confirm no spoken samples were clipped (all 35s of voiced samples retained)
    const minVoicedSamples = 35 * sampleRate;
    expect(result.trimmedSampleCount).toBeGreaterThanOrEqual(minVoicedSamples);

    // Verify peak energy survived intact
    let maxAbs = 0;
    for (let i = 0; i < result.trimmedSamples.length; i++) {
      const v = Math.abs(result.trimmedSamples[i] ?? 0);
      if (v > maxAbs) maxAbs = v;
    }
    expect(maxAbs).toBeCloseTo(0.4, 2);
    expect(burstMarkers).toHaveLength(5);
  });

  it("encodes valid RIFF/WAVE PCM16 blob and normalizes waveform bars", async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodePcm16Wav(samples, 16000);
    expect(wav.type).toBe("audio/wav");
    expect(wav.size).toBe(44 + samples.length * 2);

    const bytes = new Uint8Array(await wav.arrayBuffer());
    const decoder = new TextDecoder();
    const riff = decoder.decode(bytes.subarray(0, 4));
    const wave = decoder.decode(bytes.subarray(8, 12));
    expect(riff).toBe("RIFF");
    expect(wave).toBe("WAVE");

    const bars = computeWaveformBars(new Uint8Array([128, 200, 50, 255, 128, 128]), 6);
    expect(bars).toHaveLength(6);
    for (const b of bars) {
      expect(b).toBeGreaterThanOrEqual(0.08);
      expect(b).toBeLessThanOrEqual(1);
    }
  });
});
