import { extractCodeIdentifiers, type CodeSliceForProbes } from "./probe-generator";

export const DEFAULT_GEMINI_STT_MODEL = "gemini-3.5-transcribe";
export const DEFAULT_OPENAI_STT_MODEL = "gpt-transcribe";
export const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB upload cap
export const EDITABLE_TRANSCRIPT_WINDOW_SEC = 10;

export type SttProvider = "gemini" | "openai";

/**
 * Deprecated STT models explicitly prohibited by CodeDefend Operating Contract #4.
 * (OpenAI whisper-1 & gpt-4o-transcribe shutdown window.)
 */
export const DEPRECATED_STT_MODELS = new Set([
  "whisper-1",
  "gpt-4o-transcribe",
  "gpt-4o-mini-transcribe",
]);

const GENERIC_CODE_KEYWORDS = new Set([
  "const",
  "let",
  "var",
  "function",
  "return",
  "async",
  "await",
  "export",
  "import",
  "from",
  "default",
  "interface",
  "type",
  "class",
  "extends",
  "implements",
  "new",
  "this",
  "true",
  "false",
  "null",
  "undefined",
  "void",
  "string",
  "number",
  "boolean",
  "unknown",
  "any",
  "Promise",
  "Array",
  "Record",
  "try",
  "catch",
  "finally",
  "throw",
  "for",
  "while",
  "switch",
  "case",
  "break",
  "continue",
  "else",
  "def",
  "self",
  "None",
  "True",
  "False",
  "elif",
  "pass",
]);

export interface TechnicalWerResult {
  wer: number; // 0..1 (lower is better; Day 16 target < 0.10)
  totalTargetTerms: number;
  missedCount: number;
  matchedTerms: string[];
  missedTerms: string[];
}

export interface TranscribeDefenseAudioInput {
  audioBytes: Uint8Array;
  mimeType: string;
  provider?: SttProvider;
  model?: string;
  vocabularyTerms?: string[];
  apiKey?: string;
  proxyUrl?: string;
  useTrial?: boolean;
  supabaseJwt?: string;
  fetchImpl?: typeof fetch;
}

export interface TranscribeDefenseAudioOutput {
  transcript: string;
  provider: SttProvider;
  model: string;
  vocabularyHints: string[];
  latencyMs: number;
}

export function isDeprecatedSttModel(model: string): boolean {
  return DEPRECATED_STT_MODELS.has(model.trim().toLowerCase());
}

export function assertSupportedSttModel(provider: SttProvider, model: string): void {
  const normalized = model.trim().toLowerCase();
  if (!normalized) {
    throw new Error("STT model identifier cannot be empty.");
  }
  if (isDeprecatedSttModel(normalized)) {
    throw new Error(
      `Deprecated STT model "${model}" is blocked. Use "${DEFAULT_GEMINI_STT_MODEL}" or "${DEFAULT_OPENAI_STT_MODEL}".`,
    );
  }
  if (provider === "openai" && normalized.includes("whisper")) {
    throw new Error(
      `Legacy Whisper model "${model}" is blocked. Use "${DEFAULT_OPENAI_STT_MODEL}".`,
    );
  }
}

/**
 * Extracts high-signal technical identifiers from sliced AST functions for STT prompt biasing.
 * Prioritizes function names, camelCase/PascalCase/snake_case symbols, and excludes generic keywords.
 */
export function extractAstVocabularyHints(slices: CodeSliceForProbes[], maxTerms = 25): string[] {
  const raw = extractCodeIdentifiers(slices);
  const priorityNames = new Set(slices.map((s) => s.name));
  const candidates: string[] = [];

  for (const id of raw) {
    if (id.length < 3) continue;
    if (GENERIC_CODE_KEYWORDS.has(id)) continue;
    candidates.push(id);
  }

  candidates.sort((a, b) => {
    const aPriority = priorityNames.has(a) ? 2 : /[A-Z_]/.test(a) ? 1 : 0;
    const bPriority = priorityNames.has(b) ? 2 : /[A-Z_]/.test(b) ? 1 : 0;
    if (bPriority !== aPriority) return bPriority - aPriority;
    return b.length - a.length;
  });

  return candidates.slice(0, Math.max(0, maxTerms));
}

export function buildSttPrompt(vocabularyTerms: string[]): string {
  const cleanTerms = vocabularyTerms
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 30);

  const baseInstruction =
    "Transcribe this developer PR defense audio faithfully. Keep code identifiers verbatim and preserve Hinglish (Hindi-English code-switched) phrasing naturally without translating spoken words. Return ONLY the transcript text with no markdown or commentary.";

  if (cleanTerms.length === 0) {
    return baseInstruction;
  }

  return `${baseInstruction}\nTechnical terms: ${cleanTerms.join(", ")}`;
}

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .trim();
}

/**
 * Computes Technical Term Word Error Rate (WER) specifically over AST identifiers
 * expected in `referenceText` (Day 16 gate: < 10%).
 */
export function computeTechnicalTermWer(
  referenceText: string,
  hypothesisText: string,
  targetTerms: string[],
): TechnicalWerResult {
  const refTokens = new Set(
    referenceText
      .split(/\s+/)
      .map(normalizeToken)
      .filter((t) => t.length > 0),
  );
  const hypTokens = new Set(
    hypothesisText
      .split(/\s+/)
      .map(normalizeToken)
      .filter((t) => t.length > 0),
  );

  // Deduplicate normalized target terms that actually appear in the reference transcript.
  const expectedTerms: string[] = [];
  const seen = new Set<string>();
  for (const term of targetTerms) {
    const norm = normalizeToken(term);
    if (!norm || seen.has(norm)) continue;
    if (refTokens.has(norm)) {
      seen.add(norm);
      expectedTerms.push(term);
    }
  }

  if (expectedTerms.length === 0) {
    return {
      wer: 0,
      totalTargetTerms: 0,
      missedCount: 0,
      matchedTerms: [],
      missedTerms: [],
    };
  }

  const matchedTerms: string[] = [];
  const missedTerms: string[] = [];

  for (const term of expectedTerms) {
    const norm = normalizeToken(term);
    // Also match camelCase / snake_case joined without underscores (e.g., "verify_session" vs "verifysession").
    const collapsed = norm.replace(/_/g, "");
    const found =
      hypTokens.has(norm) || Array.from(hypTokens).some((h) => h.replace(/_/g, "") === collapsed);
    if (found) {
      matchedTerms.push(term);
    } else {
      missedTerms.push(term);
    }
  }

  const wer = Math.round((missedTerms.length / expectedTerms.length) * 1000) / 1000;
  return {
    wer,
    totalTargetTerms: expectedTerms.length,
    missedCount: missedTerms.length,
    matchedTerms,
    missedTerms,
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  // Chunk conversion to avoid call-stack overflow on large audio buffers.
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(""));
}

function getFileExtensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "mp4";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

export function buildGeminiTranscribeBody(
  audioBytes: Uint8Array,
  mimeType: string,
  prompt: string,
): Record<string, unknown> {
  const normalizedMime = mimeType.split(";")[0]?.trim() || "audio/webm";
  return {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: normalizedMime,
              data: bytesToBase64(audioBytes),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
    },
  };
}

export function buildOpenAiTranscribeFormData(
  audioBytes: Uint8Array,
  mimeType: string,
  model: string,
  prompt: string,
): FormData {
  const normalizedMime = mimeType.split(";")[0]?.trim() || "audio/webm";
  const ext = getFileExtensionForMime(normalizedMime);
  const blob = new Blob([audioBytes as Uint8Array<ArrayBuffer>], { type: normalizedMime });
  const form = new FormData();
  form.set("model", model);
  form.set("file", blob, `defense.${ext}`);
  form.set("prompt", prompt);
  form.set("response_format", "json");
  return form;
}

export async function transcribeDefenseAudio(
  input: TranscribeDefenseAudioInput,
): Promise<TranscribeDefenseAudioOutput> {
  const provider: SttProvider = input.provider ?? "gemini";
  const model =
    input.model?.trim() ||
    (provider === "gemini" ? DEFAULT_GEMINI_STT_MODEL : DEFAULT_OPENAI_STT_MODEL);

  assertSupportedSttModel(provider, model);

  if (input.audioBytes.byteLength === 0) {
    throw new Error("Audio recording is empty.");
  }
  if (input.audioBytes.byteLength > MAX_AUDIO_UPLOAD_BYTES) {
    throw new Error(
      `Audio blob exceeds the 10 MB upload limit (${Math.round(input.audioBytes.byteLength / 1024 / 1024)} MB).`,
    );
  }

  const vocabularyHints = (input.vocabularyTerms ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 30);
  const prompt = buildSttPrompt(vocabularyHints);
  const fetchFn = input.fetchImpl ?? fetch;

  const isGemini = provider === "gemini";
  const headers = new Headers();
  let url = "";
  let body: string | FormData;

  if (input.proxyUrl) {
    url = input.proxyUrl;
    headers.set("X-LLM-Provider", provider);
    headers.set("X-LLM-Model", model);
    headers.set("X-LLM-Endpoint", isGemini ? "native" : "audio-transcriptions");

    if (input.useTrial) {
      headers.set("X-Use-Trial", "true");
      if (input.supabaseJwt) {
        headers.set("Authorization", `Bearer ${input.supabaseJwt}`);
      }
    } else if (input.apiKey) {
      headers.set("X-BYOK-Key", input.apiKey);
    }
  } else {
    if (!input.apiKey) {
      throw new Error("Provide either apiKey or proxyUrl for speech-to-text transcription.");
    }
    if (isGemini) {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      headers.set("x-goog-api-key", input.apiKey);
    } else {
      url = "https://api.openai.com/v1/audio/transcriptions";
      headers.set("Authorization", `Bearer ${input.apiKey}`);
    }
  }

  if (isGemini) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(buildGeminiTranscribeBody(input.audioBytes, input.mimeType, prompt));
  } else {
    // Let fetch set the multipart/form-data boundary header automatically.
    body = buildOpenAiTranscribeFormData(input.audioBytes, input.mimeType, model, prompt);
  }

  const start = performance.now();
  const res = await fetchFn(url, { method: "POST", headers, body });
  const latencyMs = Math.round(performance.now() - start);

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `STT request failed (${res.status}): ${errText.slice(0, 200) || res.statusText}`,
    );
  }

  const data = (await res.json()) as {
    text?: string;
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const transcript = isGemini
    ? (data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim() ?? "")
    : (data.text?.trim() ?? "");

  if (!transcript) {
    throw new Error("STT provider returned an empty transcript.");
  }

  return {
    transcript,
    provider,
    model,
    vocabularyHints,
    latencyMs,
  };
}
