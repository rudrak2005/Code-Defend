import { describe, expect, it } from "vitest";
import {
  buildCombinedGradingPayload,
  clearCurveballSession,
  computeExtendedCurveballDuration,
  computeRemainingCurveballSec,
  CURVEBALL_DEFAULT_DURATION_SEC,
  CURVEBALL_EXTENDED_DURATION_SEC,
  extractHighlightedSnippet,
  loadCurveballSession,
  saveCurveballSession,
  type CurveballSessionState,
  type StorageLike,
} from "./curveball-session";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

const SAMPLE_CODE = [
  "export async function verifySessionAuth(token: string | undefined) {",
  "  if (!token) {",
  "    return false;",
  "  }",
  "  if (token.startsWith('jwt_') && token.length > 20) {",
  "    return true;",
  "  }",
  "  return false;",
  "}",
].join("\n");

describe("Curveball session & anti-cheat helpers (Day 17)", () => {
  it("extracts surrounding AST snippet and highlights the exact target line", () => {
    const snippet = extractHighlightedSnippet(SAMPLE_CODE, 10, 14, 2);
    expect(snippet.map((l) => l.lineNumber)).toEqual([12, 13, 14, 15, 16]);
    const highlighted = snippet.filter((l) => l.isHighlighted);
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]?.lineNumber).toBe(14);
    expect(highlighted[0]?.text).toContain("token.startsWith('jwt_')");
  });

  it("persists curveball state across simulated page refreshes without resetting countdown", () => {
    const storage = createMemoryStorage();
    const revealedAtMs = 1_700_000_000_000;

    const initial: CurveballSessionState = {
      sessionId: "sess-refresh-guard",
      stage: "curveball",
      curveball: {
        line_ref: 14,
        counterfactual_question: "If token.length > 20 were removed, what fails first?",
      },
      primaryMode: "voice",
      primaryTranscript: "verifySessionAuth validates jwt prefix before returning true.",
      curveballMode: "text",
      curveballAnswer: "",
      sliceCode: SAMPLE_CODE,
      sliceStartLine: 10,
      sliceFilePath: "src/auth/verify.ts",
      maxDurationSec: CURVEBALL_DEFAULT_DURATION_SEC,
      revealedAtMs,
      revealLatencyMs: 2,
      completedAtMs: null,
      tabSwitchCount: 1,
      pasteCount: 0,
    };

    saveCurveballSession(initial, storage);

    // Simulate reload 6 seconds later: curveball MUST stay locked and countdown MUST be 9s (not reset to 15s).
    const restored = loadCurveballSession("sess-refresh-guard", storage);
    expect(restored).not.toBeNull();
    if (!restored) return;
    expect(restored.stage).toBe("curveball");
    expect(restored.tabSwitchCount).toBe(1);
    expect(
      computeRemainingCurveballSec(
        restored.revealedAtMs,
        restored.maxDurationSec,
        revealedAtMs + 6_000,
      ),
    ).toBe(9);

    clearCurveballSession("sess-refresh-guard", storage);
    expect(loadCurveballSession("sess-refresh-guard", storage)).toBeNull();
  });

  it("extends curveball timer from 15s to 30s for WCAG accessibility", () => {
    expect(computeExtendedCurveballDuration(CURVEBALL_DEFAULT_DURATION_SEC)).toBe(
      CURVEBALL_EXTENDED_DURATION_SEC,
    );
    expect(computeExtendedCurveballDuration(CURVEBALL_EXTENDED_DURATION_SEC)).toBe(
      CURVEBALL_EXTENDED_DURATION_SEC,
    );
  });

  it("completes primary -> instant curveball reveal (<100ms) -> combined grading payload flow", () => {
    const storage = createMemoryStorage();
    const start = performance.now();

    const state: CurveballSessionState = {
      sessionId: "sess-e2e-flow",
      stage: "curveball",
      curveball: {
        line_ref: 14,
        counterfactual_question: "If token is undefined here, which guard stops it?",
      },
      primaryMode: "text",
      primaryTranscript: "We check !token first, then validate jwt_ prefix and length > 20.",
      curveballMode: "text",
      curveballAnswer: "The !token guard on L11 returns false before startsWith is called.",
      sliceCode: SAMPLE_CODE,
      sliceStartLine: 10,
      sliceFilePath: "src/auth/verify.ts",
      maxDurationSec: CURVEBALL_DEFAULT_DURATION_SEC,
      revealedAtMs: Date.now(),
      revealLatencyMs: 0,
      completedAtMs: Date.now(),
      tabSwitchCount: 1,
      pasteCount: 1,
    };

    saveCurveballSession(state, storage);
    const loaded = loadCurveballSession("sess-e2e-flow", storage);
    const revealLatencyMs = performance.now() - start;

    expect(revealLatencyMs).toBeLessThan(100);
    expect(loaded).not.toBeNull();
    if (!loaded) return;

    const payload = buildCombinedGradingPayload({
      ...loaded,
      stage: "ready_for_grading",
      revealLatencyMs: Math.round(revealLatencyMs * 100) / 100,
    });

    expect(payload.primaryDefense.mode).toBe("text");
    expect(payload.curveball.lineRef).toBe(14);
    expect(payload.curveball.answer).toContain("L11 returns false");
    expect(payload.integritySignals.tabSwitchCount).toBe(1);
    expect(payload.integritySignals.pasteCount).toBe(1);
    expect(payload.integritySignals.revealLatencyMs).toBeLessThan(100);
  });
});
