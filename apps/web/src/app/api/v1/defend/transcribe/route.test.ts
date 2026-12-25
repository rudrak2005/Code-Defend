import { MAX_AUDIO_UPLOAD_BYTES } from "@codedefend/rubric";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

function makeRequest(form: FormData, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:3000/api/v1/defend/transcribe", {
    method: "POST",
    headers,
    body: form,
  });
}

describe("POST /api/v1/defend/transcribe", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalGeminiKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns 400 when audio field is missing", async () => {
    const form = new FormData();
    form.set("provider", "gemini");
    const res = await POST(makeRequest(form));
    expect(res.status).toBe(400);
  });

  it("returns 413 when audio exceeds 10 MB cap", async () => {
    const bigBlob = new Blob([new Uint8Array(MAX_AUDIO_UPLOAD_BYTES + 1)], { type: "audio/webm" });
    const form = new FormData();
    form.set("audio", bigBlob, "large.webm");
    const res = await POST(makeRequest(form, { "x-byok-key": "fake-key-123456" }));
    expect(res.status).toBe(413);
  });

  it("returns 400 for deprecated STT models (whisper-1 / gpt-4o-transcribe)", async () => {
    for (const model of ["whisper-1", "gpt-4o-transcribe"]) {
      const form = new FormData();
      form.set("audio", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "a.webm");
      form.set("provider", "openai");
      form.set("model", model);
      const res = await POST(makeRequest(form, { "x-byok-key": "fake-key-123456" }));
      expect(res.status).toBe(400);
    }
  });

  it("returns 401 when neither X-BYOK-Key nor server key is present", async () => {
    delete process.env.GEMINI_API_KEY;
    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" }), "a.webm");
    const res = await POST(makeRequest(form));
    expect(res.status).toBe(401);
  });

  it("transcribes audio via Gemini 3.5 Transcribe with AST vocabulary hints", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "Yeh verifySessionAuth JWT validate karta hai." }],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock;

    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array([82, 73, 70, 70])], { type: "audio/wav" }), "d.wav");
    form.set("provider", "gemini");
    form.set("vocabularyTerms", JSON.stringify(["verifySessionAuth", "JWT"]));

    const res = await POST(makeRequest(form, { "x-byok-key": "fake-gemini-key-123456" }));
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      transcript: string;
      model: string;
      vocabularyHints: string[];
      audioBytes: number;
    };
    expect(body.transcript).toBe("Yeh verifySessionAuth JWT validate karta hai.");
    expect(body.model).toBe("gemini-3.5-transcribe");
    expect(body.vocabularyHints).toEqual(["verifySessionAuth", "JWT"]);
    expect(body.audioBytes).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
