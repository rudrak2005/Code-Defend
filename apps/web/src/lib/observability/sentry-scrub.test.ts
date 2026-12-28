import { describe, expect, it } from "vitest";
import { scrubEventForObservability } from "./sentry-scrub";

describe("Observability PII & secret scrubber (Day 27)", () => {
  it("strips X-BYOK-Key, Authorization, transcripts, raw code, and query secrets", () => {
    const fakeKey = ["AIza", "SyFakeSentryLeakTestKey1234567890"].join("");
    const fakeJwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjMifQ", "signature12345"].join(".");
    const rawCode = "export function secretAuth() { return true; }";

    const scrubbed = scrubEventForObservability({
      message: `Upstream failed with key ${fakeKey}`,
      request: {
        url: `https://api.codedefend.dev/v1/llm/proxy?key=${fakeKey}`,
        headers: {
          "Content-Type": "application/json",
          "X-BYOK-Key": fakeKey,
          Authorization: `Bearer ${fakeJwt}`,
          Cookie: "sb-session=abc",
        },
        data: {
          primaryTranscript: "Yeh private Hinglish answer hai",
          curveballAnswer: "If L13 changes...",
          sourceCode: rawCode,
          meta: { ok: false },
        },
      },
      extra: {
        debug: `Bearer ${fakeJwt}`,
      },
    });

    const serialized = JSON.stringify(scrubbed);
    expect(serialized).not.toContain(fakeKey);
    expect(serialized).not.toContain(fakeJwt);
    expect(serialized).not.toContain("sb-session=abc");
    expect(serialized).not.toContain("Yeh private Hinglish answer hai");
    expect(serialized).not.toContain(rawCode);
    expect(scrubbed.request?.headers?.["X-BYOK-Key"]).toBe("[REDACTED]");
    expect(scrubbed.request?.headers?.["Content-Type"]).toBe("application/json");
    expect(scrubbed.request?.data).toEqual({
      primaryTranscript: "[REDACTED]",
      curveballAnswer: "[REDACTED]",
      sourceCode: "[REDACTED]",
      meta: { ok: false },
    });
  });
});
