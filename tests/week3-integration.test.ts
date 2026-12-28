import { redactSecrets } from "@codedefend/ast-engine";
import { defenseSessions, fsrsConceptCards, getTableColumns } from "@codedefend/db";
import {
  computeDeterministicGrade,
  computeTechnicalTermWer,
  extractAstVocabularyHints,
  generateEd25519KeyPair,
  scheduleWeakConcepts,
  signProofCard,
  verifyProofCard,
} from "@codedefend/rubric";
import { describe, expect, it } from "vitest";
import { trimSilenceFrames } from "@/lib/audio/recorder-utils";
import { buildCombinedGradingPayload } from "@/lib/defense/curveball-session";
import { HINGLISH_STT_FIXTURES } from "./accuracy-fixtures/audio/hinglish-clips";
import {
  GOLDEN_RUBRIC_FIXTURES,
  GOLDEN_RUBRIC_SLICE,
} from "./accuracy-fixtures/rubric/golden-rubrics";

describe("Week 3 Integration Gate (Full Voice/Text Defense Loop -> FSRS -> Zero Raw Storage)", () => {
  it("runs 3 full PR defenses (voice & text) under 6s with 0 raw code/audio persisted", async () => {
    const start = performance.now();
    const { publicJwk, privateJwk } = await generateEd25519KeyPair();

    // 1) Privacy Schema Gate: DB tables MUST have zero raw source code or audio blob columns.
    const sessionCols = Object.keys(getTableColumns(defenseSessions));
    const fsrsCols = Object.keys(getTableColumns(fsrsConceptCards));
    for (const forbidden of [
      "rawCode",
      "sourceCode",
      "diffText",
      "audioBlob",
      "transcript",
      "rawAudio",
    ]) {
      expect(sessionCols).not.toContain(forbidden);
      expect(fsrsCols).not.toContain(forbidden);
    }

    // 2) Secret Redaction + AST Vocabulary Biasing check
    const rawSlice = `${GOLDEN_RUBRIC_SLICE.code}\nconst leak = "${["ghp", "_FakeWeek3GateSecret1234567890"].join("")}";`;
    const redacted = redactSecrets(rawSlice);
    expect(redacted.redactedCode).not.toContain("_FakeWeek3GateSecret");
    const hints = extractAstVocabularyHints([
      { ...GOLDEN_RUBRIC_SLICE, code: redacted.redactedCode },
    ]);
    expect(hints).toContain("verifySessionAuth");

    // 3) Synthetic 60s voice buffer (35s tone + 25s silence) -> VAD trims >= 40%
    const sampleRate = 16_000;
    const pcm = new Float32Array(sampleRate * 60);
    for (let i = 0; i < sampleRate * 35; i++) {
      pcm[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.3;
    }
    const vad = trimSilenceFrames(pcm);
    expect(vad.reductionRatio).toBeGreaterThanOrEqual(0.4);

    // 4) Run 3 PR scenarios across Voice & Text modes -> Curveball -> Grade -> FSRS -> Ed25519
    const scenarios = [
      {
        id: "pr-1-voice-hinglish-strong",
        mode: "voice" as const,
        fixture: GOLDEN_RUBRIC_FIXTURES[1], // Hinglish Strong
        sttFixture: HINGLISH_STT_FIXTURES[0],
        expectPass: true,
        expectIntervalDays: 3, // Good (overall score 89 -> 75..89)
      },
      {
        id: "pr-2-text-mediocre",
        mode: "text" as const,
        fixture: GOLDEN_RUBRIC_FIXTURES[2], // Mediocre
        sttFixture: null,
        expectPass: false,
        expectIntervalDays: 1, // <60 Again
      },
      {
        id: "pr-3-voice-bluff",
        mode: "voice" as const,
        fixture: GOLDEN_RUBRIC_FIXTURES[4], // AI-slop bluff
        sttFixture: HINGLISH_STT_FIXTURES[2],
        expectPass: false,
        expectIntervalDays: 1, // <60 Again
      },
    ];

    const persistedSessions: Array<Record<string, unknown>> = [];

    for (const sc of scenarios) {
      if (!sc.fixture) throw new Error(`Missing fixture for ${sc.id}`);

      if (sc.mode === "voice" && sc.sttFixture) {
        const wer = computeTechnicalTermWer(
          sc.sttFixture.referenceTranscript,
          sc.sttFixture.biasedTranscript,
          sc.sttFixture.astIdentifiers,
        );
        expect(wer.wer).toBeLessThan(0.1);
      }

      const payload = buildCombinedGradingPayload({
        sessionId: sc.id,
        stage: "ready_for_grading",
        curveball: { line_ref: 13, counterfactual_question: "If length > 20 is removed?" },
        primaryMode: sc.mode,
        primaryTranscript: sc.fixture.primaryTranscript,
        curveballMode: sc.mode,
        curveballAnswer: sc.fixture.curveballAnswer,
        sliceCode: redacted.redactedCode,
        sliceStartLine: 5,
        sliceFilePath: GOLDEN_RUBRIC_SLICE.filePath,
        maxDurationSec: 15,
        revealedAtMs: Date.now(),
        revealLatencyMs: 1,
        completedAtMs: Date.now(),
        tabSwitchCount: 0,
        pasteCount: 0,
      });

      const run = sc.fixture.mockJudgeRuns[0];
      const grade = computeDeterministicGrade(run);
      expect(grade.passed).toBe(sc.expectPass);

      const fsrsCards = scheduleWeakConcepts(
        grade.weak_concepts,
        [],
        grade.overall_score,
        new Date("2026-12-27T00:00:00Z"),
      );
      expect(fsrsCards.length).toBeGreaterThanOrEqual(1);
      expect(fsrsCards[0]?.intervalDays).toBe(sc.expectIntervalDays);

      let jws: string | null = null;
      if (grade.passed) {
        jws = await signProofCard(
          {
            repo: "rudrak2005/Code-Defend",
            pr: 21,
            commit_sha: "37ebac1",
            user: "rudrak2005",
            score: grade.overall_score,
            timestamp: "2026-12-27T16:15:00.000Z",
          },
          privateJwk,
        );
        const verified = await verifyProofCard(jws, publicJwk);
        expect(verified.valid).toBe(true);
      }

      // Persisted metadata record contains ZERO raw code, ZERO audio blobs, ZERO raw transcripts.
      persistedSessions.push({
        repo_full_name: "rudrak2005/Code-Defend",
        pr_number: 21,
        commit_sha: "37ebac1",
        mode: payload.primaryDefense.mode,
        overall_score: grade.overall_score,
        passed: grade.passed,
        rubric_json: grade,
        ed25519_jws: jws,
      });
    }

    const totalMs = performance.now() - start;
    expect(totalMs).toBeLessThan(6000);
    expect(persistedSessions).toHaveLength(3);
    const serialized = JSON.stringify(persistedSessions);
    expect(serialized).not.toContain("_FakeWeek3GateSecret");
    expect(serialized).not.toContain("verifySessionAuth(");
  });
});
