import {
  DEFAULT_GEMINI_STT_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  isDeprecatedSttModel,
  MAX_AUDIO_UPLOAD_BYTES,
  transcribeDefenseAudio,
  type SttProvider,
} from "@codedefend/rubric";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

function parseVocabularyTerms(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((s) => s.trim())
        .slice(0, 30);
    }
  } catch {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 30);
  }
  return [];
}

/**
 * Stateless STT transcription route (Zero raw audio persistence, zero transcript logging).
 * Supports Gemini 3.5 Transcribe and OpenAI gpt-transcribe; blocks deprecated Whisper/4o models.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data payload." }, { status: 400 });
  }

  const audioEntry = formData.get("audio");
  if (!audioEntry || typeof audioEntry === "string") {
    return NextResponse.json({ error: "Missing audio file field." }, { status: 400 });
  }

  if (audioEntry.size === 0) {
    return NextResponse.json({ error: "Audio recording is empty." }, { status: 400 });
  }

  if (audioEntry.size > MAX_AUDIO_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "Audio blob exceeds the 10 MB upload limit." },
      { status: 413 },
    );
  }

  const rawProvider = String(formData.get("provider") ?? "gemini")
    .trim()
    .toLowerCase();
  if (rawProvider !== "gemini" && rawProvider !== "openai") {
    return NextResponse.json(
      { error: "Unsupported STT provider. Allowed: gemini, openai." },
      { status: 400 },
    );
  }
  const provider: SttProvider = rawProvider;

  const rawModel = String(formData.get("model") ?? "").trim();
  const model =
    rawModel || (provider === "gemini" ? DEFAULT_GEMINI_STT_MODEL : DEFAULT_OPENAI_STT_MODEL);

  if (
    isDeprecatedSttModel(model) ||
    (provider === "openai" && model.toLowerCase().includes("whisper"))
  ) {
    return NextResponse.json(
      {
        error: `Deprecated STT model "${model}" is blocked. Use "${DEFAULT_GEMINI_STT_MODEL}" or "${DEFAULT_OPENAI_STT_MODEL}".`,
      },
      { status: 400 },
    );
  }

  const byokKey = request.headers.get("x-byok-key")?.trim();
  const apiKey =
    byokKey || (provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY);

  if (!apiKey) {
    const envName = provider === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
    return NextResponse.json(
      { error: `Provide X-BYOK-Key header or configure ${envName}.` },
      { status: 401 },
    );
  }

  const vocabularyTerms = parseVocabularyTerms(formData.get("vocabularyTerms"));
  const audioBytes = new Uint8Array(await audioEntry.arrayBuffer());
  const mimeType = audioEntry.type || "audio/webm";

  try {
    const result = await transcribeDefenseAudio({
      audioBytes,
      mimeType,
      provider,
      model,
      vocabularyTerms,
      apiKey,
    });

    return NextResponse.json(
      {
        transcript: result.transcript,
        provider: result.provider,
        model: result.model,
        vocabularyHints: result.vocabularyHints,
        latencyMs: result.latencyMs,
        audioBytes: audioBytes.byteLength,
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to transcribe audio";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
