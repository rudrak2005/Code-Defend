export const DEFAULT_RECORDING_DURATION_SEC = 60;
export const EXTENDED_RECORDING_DURATION_SEC = 120;
export const MAX_AUDIO_BITRATE_BPS = 32_000;
export const VAD_SAMPLE_RATE = 16_000;
export const VAD_FRAME_SIZE = 480; // 30ms frame at 16kHz (Silero VAD frame size)
export const VAD_DEFAULT_RMS_THRESHOLD = 0.015;
export const VAD_DEFAULT_PAD_FRAMES = 6; // 180ms speech onset/offset hangover padding

export const AUDIO_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

export interface VadTrimResult {
  trimmedSamples: Float32Array;
  originalSampleCount: number;
  trimmedSampleCount: number;
  reductionRatio: number;
  keptFrames: number;
  totalFrames: number;
}

export interface VadTrimOptions {
  frameSize?: number;
  rmsThreshold?: number;
  padFrames?: number;
}

/**
 * Selects the best supported MediaRecorder audio MIME type across Chrome, Firefox, and Safari.
 */
export function negotiateAudioMimeType(
  isTypeSupported?: (mimeType: string) => boolean,
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) return null;

  for (const candidate of AUDIO_MIME_CANDIDATES) {
    try {
      if (checker(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore browser-specific MIME probe exceptions and try next candidate.
    }
  }

  return null;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function computeExtendedDuration(currentMaxSec: number): number {
  return currentMaxSec >= EXTENDED_RECORDING_DURATION_SEC
    ? EXTENDED_RECORDING_DURATION_SEC
    : DEFAULT_RECORDING_DURATION_SEC + 60;
}

/**
 * Strips dead-silence frames using per-frame RMS energy with symmetric hangover padding
 * so word onsets and trailing consonants are preserved without clipping.
 */
export function trimSilenceFrames(
  samples: Float32Array,
  options: VadTrimOptions = {},
): VadTrimResult {
  const frameSize = options.frameSize ?? VAD_FRAME_SIZE;
  const rmsThreshold = options.rmsThreshold ?? VAD_DEFAULT_RMS_THRESHOLD;
  const padFrames = options.padFrames ?? VAD_DEFAULT_PAD_FRAMES;

  if (samples.length === 0 || frameSize <= 0) {
    return {
      trimmedSamples: new Float32Array(0),
      originalSampleCount: samples.length,
      trimmedSampleCount: 0,
      reductionRatio: 0,
      keptFrames: 0,
      totalFrames: 0,
    };
  }

  const totalFrames = Math.ceil(samples.length / frameSize);
  const activeFlags = new Uint8Array(totalFrames);

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const start = frameIdx * frameSize;
    const end = Math.min(start + frameSize, samples.length);
    const len = end - start;
    if (len <= 0) continue;

    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i] ?? 0;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / len);
    if (rms >= rmsThreshold) {
      activeFlags[frameIdx] = 1;
    }
  }

  // Dilate active speech mask symmetrically by `padFrames` to prevent word clipping.
  const keepFlags = new Uint8Array(totalFrames);
  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (activeFlags[frameIdx] !== 1) continue;
    const from = Math.max(0, frameIdx - padFrames);
    const to = Math.min(totalFrames - 1, frameIdx + padFrames);
    for (let k = from; k <= to; k++) {
      keepFlags[k] = 1;
    }
  }

  let keptFrames = 0;
  let trimmedLength = 0;
  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (keepFlags[frameIdx] !== 1) continue;
    keptFrames++;
    const start = frameIdx * frameSize;
    const end = Math.min(start + frameSize, samples.length);
    trimmedLength += end - start;
  }

  const trimmedSamples = new Float32Array(trimmedLength);
  let writeOffset = 0;
  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (keepFlags[frameIdx] !== 1) continue;
    const start = frameIdx * frameSize;
    const end = Math.min(start + frameSize, samples.length);
    trimmedSamples.set(samples.subarray(start, end), writeOffset);
    writeOffset += end - start;
  }

  const reductionRatio =
    samples.length > 0 ? Math.max(0, (samples.length - trimmedSamples.length) / samples.length) : 0;

  return {
    trimmedSamples,
    originalSampleCount: samples.length,
    trimmedSampleCount: trimmedSamples.length,
    reductionRatio,
    keptFrames,
    totalFrames,
  };
}

/**
 * Encodes mono Float32 PCM samples into a compact 16-bit RIFF/WAVE Blob for STT upload & playback.
 */
export function encodePcm16Wav(samples: Float32Array, sampleRate = VAD_SAMPLE_RATE): Blob {
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string): void => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Converts AnalyserNode byte frequency/time-domain data into normalized 0..1 waveform bars.
 */
export function computeWaveformBars(data: Uint8Array, barCount = 24): number[] {
  if (barCount <= 0) return [];
  if (data.length === 0) return Array.from({ length: barCount }, () => 0.08);

  const step = Math.max(1, Math.floor(data.length / barCount));
  const bars: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(start + step, data.length);
    let sum = 0;
    for (let j = start; j < end; j++) {
      // Time-domain samples center at 128; compute deviation magnitude.
      sum += Math.abs((data[j] ?? 128) - 128) / 128;
    }
    const avg = end > start ? sum / (end - start) : 0;
    bars.push(Math.max(0.08, Math.min(1, avg * 2.5)));
  }

  return bars;
}
