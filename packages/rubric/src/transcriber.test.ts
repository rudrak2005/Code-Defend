import { describe, expect, it, vi } from "vitest";
import { HINGLISH_STT_FIXTURES } from "../../../tests/accuracy-fixtures/audio/hinglish-clips";
import {
  assertSupportedSttModel,
  buildSttPrompt,
  computeTechnicalTermWer,
  DEFAULT_GEMINI_STT_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  extractAstVocabularyHints,
  MAX_AUDIO_UPLOAD_BYTES,
  transcribeDefenseAudio,
} from "./transcriber";

describe("AST-biased STT transcriber (Day 16)", () => {
  it("blocks deprecated STT models (whisper-1, gpt-4o-transcribe, gpt-4o-mini-transcribe)", () => {
    expect(() => assertSupportedSttModel("openai", "whisper-1")).toThrow(/Deprecated STT model/i);
    expect(() => assertSupportedSttModel("openai", "gpt-4o-transcribe")).toThrow(
      /Deprecated STT model/i,
    );
    expect(() => assertSupportedSttModel("openai", "gpt-4o-mini-transcribe")).toThrow(
      /Deprecated STT model/i,
    );
    expect(() => assertSupportedSttModel("openai", "whisper-large-v3")).toThrow(/Legacy Whisper/i);

    expect(() => assertSupportedSttModel("gemini", DEFAULT_GEMINI_STT_MODEL)).not.toThrow();
    expect(() => assertSupportedSttModel("openai", DEFAULT_OPENAI_STT_MODEL)).not.toThrow();
  });

  it("extracts prioritized AST vocabulary hints excluding generic keywords", () => {
    const hints = extractAstVocabularyHints([
      {
        filePath: "src/auth/verify.ts",
        name: "verifySessionAuth",
        startLine: 1,
        endLine: 10,
        code: [
          "export async function verifySessionAuth(token: string, fallbackSecret: string): Promise<boolean> {",
          "  const isAdmin = token.startsWith('jwt_');",
          "  return isAdmin && Boolean(fallbackSecret);",
          "}",
        ].join("\n"),
      },
    ]);

    expect(hints[0]).toBe("verifySessionAuth");
    expect(hints).toContain("fallbackSecret");
    expect(hints).toContain("startsWith");
    expect(hints).not.toContain("const");
    expect(hints).not.toContain("async");
    expect(hints).not.toContain("return");

    const prompt = buildSttPrompt(hints);
    expect(prompt).toContain("Hinglish");
    expect(prompt).toContain("Technical terms: verifySessionAuth");
  });

  it("achieves < 10% Technical Term WER with AST prompt biasing across 3 Hinglish clips", () => {
    for (const fixture of HINGLISH_STT_FIXTURES) {
      const unbiased = computeTechnicalTermWer(
        fixture.referenceTranscript,
        fixture.unbiasedTranscript,
        fixture.astIdentifiers,
      );
      const biased = computeTechnicalTermWer(
        fixture.referenceTranscript,
        fixture.biasedTranscript,
        fixture.astIdentifiers,
      );

      expect(unbiased.totalTargetTerms).toBeGreaterThanOrEqual(5);
      expect(biased.wer).toBeLessThan(0.1);
      expect(biased.wer).toBeLessThan(unbiased.wer);
    }
  });

  it("rejects empty or > 10 MB audio blobs before network call", async () => {
    const mockFetch = vi.fn<typeof fetch>();

    await expect(
      transcribeDefenseAudio({
        audioBytes: new Uint8Array(0),
        mimeType: "audio/webm",
        apiKey: "fake-key-123456",
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/empty/i);

    await expect(
      transcribeDefenseAudio({
        audioBytes: new Uint8Array(MAX_AUDIO_UPLOAD_BYTES + 1),
        mimeType: "audio/webm",
        apiKey: "fake-key-123456",
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(/10 MB/i);

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends Gemini 3.5 Transcribe inline_data payload with AST vocabulary hints", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "Yeh verifySessionAuth JWT check karta hai." }] } },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ) as unknown as Response,
    );

    const result = await transcribeDefenseAudio({
      audioBytes: new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]),
      mimeType: "audio/webm;codecs=opus",
      provider: "gemini",
      vocabularyTerms: ["verifySessionAuth", "JWT"],
      apiKey: "fake-gemini-key-123456",
      fetchImpl: mockFetch,
    });

    expect(result.model).toBe("gemini-3.5-transcribe");
    expect(result.transcript).toBe("Yeh verifySessionAuth JWT check karta hai.");
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent",
    );

    const sentBody = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body)) as {
      contents: Array<{
        parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }>;
      }>;
    };
    expect(sentBody.contents[0]?.parts[0]?.text).toContain("verifySessionAuth, JWT");
    expect(sentBody.contents[0]?.parts[1]?.inline_data?.mime_type).toBe("audio/webm");
  });

  it("routes OpenAI gpt-transcribe multipart audio through the Cloudflare Edge Proxy", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ text: "Isme AbortController useEffect me hai." }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }) as unknown as Response,
    );

    const result = await transcribeDefenseAudio({
      audioBytes: new Uint8Array([1, 2, 3, 4, 5]),
      mimeType: "audio/mp4",
      provider: "openai",
      vocabularyTerms: ["AbortController", "useEffect"],
      apiKey: "fake-openai-key-123456",
      proxyUrl: "https://edge.codedefend.dev/v1/llm/proxy",
      fetchImpl: mockFetch,
    });

    expect(result.model).toBe("gpt-transcribe");
    expect(result.transcript).toBe("Isme AbortController useEffect me hai.");

    const reqUrl = mockFetch.mock.calls[0]?.[0];
    const reqHeaders = mockFetch.mock.calls[0]?.[1]?.headers as Headers;
    const reqBody = mockFetch.mock.calls[0]?.[1]?.body;
    expect(reqUrl).toBe("https://edge.codedefend.dev/v1/llm/proxy");
    expect(reqHeaders.get("X-LLM-Provider")).toBe("openai");
    expect(reqHeaders.get("X-LLM-Model")).toBe("gpt-transcribe");
    expect(reqHeaders.get("X-LLM-Endpoint")).toBe("audio-transcriptions");
    expect(reqHeaders.get("X-BYOK-Key")).toBe("fake-openai-key-123456");
    expect(reqBody).toBeInstanceOf(FormData);
    expect((reqBody as FormData).get("model")).toBe("gpt-transcribe");
    expect((reqBody as FormData).get("prompt")).toContain("AbortController, useEffect");
  });
});
