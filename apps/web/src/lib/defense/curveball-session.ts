export const CURVEBALL_DEFAULT_DURATION_SEC = 15;
export const CURVEBALL_EXTENDED_DURATION_SEC = 30;
export const CURVEBALL_STORAGE_PREFIX = "codedefend:curveball:";

export type CurveballStage = "primary" | "curveball" | "ready_for_grading";

export interface CurveballQuestion {
  line_ref: number;
  counterfactual_question: string;
}

export interface HighlightedCodeLine {
  lineNumber: number;
  text: string;
  isHighlighted: boolean;
}

export interface CurveballSessionState {
  sessionId: string;
  stage: CurveballStage;
  curveball: CurveballQuestion;
  primaryMode: "voice" | "text";
  primaryTranscript: string;
  curveballMode: "voice" | "text";
  curveballAnswer: string;
  sliceCode: string;
  sliceStartLine: number;
  sliceFilePath: string;
  maxDurationSec: number;
  revealedAtMs: number;
  revealLatencyMs: number;
  completedAtMs: number | null;
  tabSwitchCount: number;
  pasteCount: number;
}

export interface CombinedGradingPayload {
  sessionId: string;
  primaryDefense: {
    mode: "voice" | "text";
    transcript: string;
  };
  curveball: {
    lineRef: number;
    question: string;
    mode: "voice" | "text";
    answer: string;
  };
  integritySignals: {
    tabSwitchCount: number;
    pasteCount: number;
    revealLatencyMs: number;
    extendedAccessibilityTimer: boolean;
  };
  submittedAtIso: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultSessionStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getCurveballStorageKey(sessionId: string): string {
  const safeId = sessionId.trim() || "default";
  return `${CURVEBALL_STORAGE_PREFIX}${safeId}`;
}

export function computeExtendedCurveballDuration(currentMaxSec: number): number {
  return currentMaxSec >= CURVEBALL_EXTENDED_DURATION_SEC
    ? CURVEBALL_EXTENDED_DURATION_SEC
    : CURVEBALL_DEFAULT_DURATION_SEC + 15;
}

/**
 * Computes remaining seconds from the original reveal timestamp so refreshing the page
 * does NOT reset the 15-second (or 30-second WCAG) curveball countdown.
 */
export function computeRemainingCurveballSec(
  revealedAtMs: number,
  maxDurationSec: number,
  nowMs: number = Date.now(),
): number {
  const elapsedSec = Math.max(0, Math.floor((nowMs - revealedAtMs) / 1000));
  return Math.max(0, maxDurationSec - elapsedSec);
}

export function saveCurveballSession(
  state: CurveballSessionState,
  storage: StorageLike | null = getDefaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(getCurveballStorageKey(state.sessionId), JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode exceptions.
  }
}

export function loadCurveballSession(
  sessionId: string,
  storage: StorageLike | null = getDefaultSessionStorage(),
): CurveballSessionState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getCurveballStorageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CurveballSessionState>;
    if (
      !parsed ||
      typeof parsed.sessionId !== "string" ||
      (parsed.stage !== "primary" &&
        parsed.stage !== "curveball" &&
        parsed.stage !== "ready_for_grading") ||
      !parsed.curveball ||
      typeof parsed.curveball.line_ref !== "number" ||
      typeof parsed.curveball.counterfactual_question !== "string"
    ) {
      return null;
    }
    return {
      sessionId: parsed.sessionId,
      stage: parsed.stage,
      curveball: parsed.curveball,
      primaryMode: parsed.primaryMode === "voice" ? "voice" : "text",
      primaryTranscript:
        typeof parsed.primaryTranscript === "string" ? parsed.primaryTranscript : "",
      curveballMode: parsed.curveballMode === "voice" ? "voice" : "text",
      curveballAnswer: typeof parsed.curveballAnswer === "string" ? parsed.curveballAnswer : "",
      sliceCode: typeof parsed.sliceCode === "string" ? parsed.sliceCode : "",
      sliceStartLine: typeof parsed.sliceStartLine === "number" ? parsed.sliceStartLine : 1,
      sliceFilePath: typeof parsed.sliceFilePath === "string" ? parsed.sliceFilePath : "",
      maxDurationSec:
        typeof parsed.maxDurationSec === "number"
          ? parsed.maxDurationSec
          : CURVEBALL_DEFAULT_DURATION_SEC,
      revealedAtMs: typeof parsed.revealedAtMs === "number" ? parsed.revealedAtMs : Date.now(),
      revealLatencyMs: typeof parsed.revealLatencyMs === "number" ? parsed.revealLatencyMs : 0,
      completedAtMs: typeof parsed.completedAtMs === "number" ? parsed.completedAtMs : null,
      tabSwitchCount: typeof parsed.tabSwitchCount === "number" ? parsed.tabSwitchCount : 0,
      pasteCount: typeof parsed.pasteCount === "number" ? parsed.pasteCount : 0,
    };
  } catch {
    return null;
  }
}

export function clearCurveballSession(
  sessionId: string,
  storage: StorageLike | null = getDefaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(getCurveballStorageKey(sessionId));
  } catch {
    // Ignore storage cleanup errors.
  }
}

/**
 * Extracts a compact code snippet centered on `targetLineRef` with exact highlight marking.
 */
export function extractHighlightedSnippet(
  sliceCode: string,
  sliceStartLine: number,
  targetLineRef: number,
  contextLines = 3,
): HighlightedCodeLine[] {
  if (!sliceCode) return [];
  const lines = sliceCode.split(/\r?\n/);
  const minLine = Math.max(sliceStartLine, targetLineRef - contextLines);
  const maxLine = Math.min(sliceStartLine + lines.length - 1, targetLineRef + contextLines);

  const snippet: HighlightedCodeLine[] = [];
  for (let lineNum = minLine; lineNum <= maxLine; lineNum++) {
    const idx = lineNum - sliceStartLine;
    const text = lines[idx];
    if (text === undefined) continue;
    snippet.push({
      lineNumber: lineNum,
      text,
      isHighlighted: lineNum === targetLineRef,
    });
  }
  return snippet;
}

/**
 * Builds the Day 18 rubric grading payload combining primary defense + live curveball response.
 */
export function buildCombinedGradingPayload(
  state: CurveballSessionState,
  nowMs: number = Date.now(),
): CombinedGradingPayload {
  return {
    sessionId: state.sessionId,
    primaryDefense: {
      mode: state.primaryMode,
      transcript: state.primaryTranscript.trim(),
    },
    curveball: {
      lineRef: state.curveball.line_ref,
      question: state.curveball.counterfactual_question,
      mode: state.curveballMode,
      answer: state.curveballAnswer.trim(),
    },
    integritySignals: {
      tabSwitchCount: state.tabSwitchCount,
      pasteCount: state.pasteCount,
      revealLatencyMs: state.revealLatencyMs,
      extendedAccessibilityTimer: state.maxDurationSec > CURVEBALL_DEFAULT_DURATION_SEC,
    },
    submittedAtIso: new Date(state.completedAtMs ?? nowMs).toISOString(),
  };
}
