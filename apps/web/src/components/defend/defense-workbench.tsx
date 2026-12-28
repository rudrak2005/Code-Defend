"use client";

import {
  buildGraderPrompt,
  buildProbePrompt,
  extractAstVocabularyHints,
  parseAndComputeGrade,
  parseProbeGenerationJson,
  verifyProbeGrounding,
} from "@codedefend/rubric";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, Eye, EyeOff, FileCode2, Lock, Play, RotateCcw } from "lucide-react";
import { StatusAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fieldHintClass, fieldInputClass, fieldLabelClass } from "@/components/ui/field";
import { useAstParser } from "@/hooks/use-ast-parser";
import {
  buildCombinedGradingPayload,
  clearCurveballSession,
  CURVEBALL_DEFAULT_DURATION_SEC,
  loadCurveballSession,
  saveCurveballSession,
  type CombinedGradingPayload,
  type CurveballSessionState,
} from "@/lib/defense/curveball-session";
import {
  buildDemoProbes,
  DEMO_FILE_PATH,
  DEMO_PR_LABEL,
  DEMO_SAMPLE_CODE,
  gradeDemoDefense,
} from "@/lib/defense/demo-mode";
import {
  autoDetectChangedLines,
  extractFilesFromDiff,
  parsePrUrl,
  previewRedactedSecrets,
  type DetectedDiffFile,
} from "@/lib/defense/diff-auto-detect";
import { loadByokKey } from "@/lib/byok/key-store";
import { chatWithLocalOllama, type OllamaSettings } from "@/lib/byok/ollama-client";
import { DEFAULT_OLLAMA_SETTINGS, loadOllamaSettings } from "@/lib/byok/ollama-settings";
import { CodeEditor } from "./code-editor";
import { CurveballModal } from "./curveball-modal";
import { DefenseProgressBar, type DefenseStage } from "./defense-progress-bar";
import { MicTestPanel } from "./mic-test-panel";
import { RubricResultCard, type RubricGradePayload } from "./rubric-result-card";
import { SecretRedactionBanner } from "./secret-redaction-banner";
import { VoiceRecorderPanel, type ConfirmedDefenseResponse } from "./voice-recorder-panel";

interface ProbeItem {
  id: string;
  line_ref: number;
  question: string;
  focus_area: string;
}

interface ProbeResponse {
  probes: ProbeItem[];
  curveball: {
    line_ref: number;
    counterfactual_question: string;
  };
  grounding: {
    grounded: boolean;
    groundingScore: number;
    passedChecks: number;
    totalChecks: number;
    invalidLineRefs: number[];
    hallucinatedIdentifiers: string[];
  };
  model: string;
  latencyMs: number;
  redactedCount: number;
}

interface SliceSummary {
  name: string;
  startLine: number;
  endLine: number;
  complexityScore: number;
  estimatedTokens: number;
  code: string;
}

export interface DefenseWorkbenchProps {
  sessionId?: string;
  initialDemo?: boolean;
  initialPrUrl?: string;
}

export function DefenseWorkbench({
  sessionId = "pending",
  initialDemo = false,
  initialPrUrl = "",
}: DefenseWorkbenchProps) {
  const { ready, sliceFile } = useAstParser();
  const [isDemoMode, setIsDemoMode] = useState(initialDemo);
  const [ollamaSettings, setOllamaSettings] = useState<OllamaSettings>(DEFAULT_OLLAMA_SETTINGS);
  const [completedProofUrl, setCompletedProofUrl] = useState<string | null>(null);
  const [prUrlInput, setPrUrlInput] = useState(initialPrUrl);
  const [prLoading, setPrLoading] = useState(false);
  const [prFiles, setPrFiles] = useState<DetectedDiffFile[]>([]);
  const [activePrLabel, setActivePrLabel] = useState<string | null>(
    initialDemo ? DEMO_PR_LABEL : null,
  );
  const [filePath, setFilePath] = useState(DEMO_FILE_PATH);
  const [sourceCode, setSourceCode] = useState(DEMO_SAMPLE_CODE);
  const [diffChangedLines, setDiffChangedLines] = useState<number[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topSlices, setTopSlices] = useState<SliceSummary[]>([]);
  const [probeData, setProbeData] = useState<ProbeResponse | null>(null);
  const [curveballRevealed, setCurveballRevealed] = useState(false);
  const [answerMode, setAnswerMode] = useState<"voice" | "text">("voice");
  const [confirmedDefense, setConfirmedDefense] = useState<ConfirmedDefenseResponse | null>(null);
  const [activeCurveball, setActiveCurveball] = useState<CurveballSessionState | null>(null);
  const [gradingPayload, setGradingPayload] = useState<CombinedGradingPayload | null>(null);
  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [gradeResult, setGradeResult] = useState<{
    grade: RubricGradePayload;
    model: string;
    temperature: number;
    latencyMs: number;
  } | null>(null);
  const [fsrsStatus, setFsrsStatus] = useState<string | null>(null);

  // Auto-detect changed lines: use diff lines when loaded from PR URL, otherwise scan code.
  const detectedChangedLines = useMemo(
    () => diffChangedLines ?? autoDetectChangedLines(sourceCode, 5),
    [diffChangedLines, sourceCode],
  );

  // Live secret redaction preview computed locally in the browser before sending anything to AI.
  const redactionPreview = useMemo(() => previewRedactedSecrets(sourceCode), [sourceCode]);

  const currentStage: DefenseStage = gradeResult
    ? "result"
    : probeData || gradingPayload
      ? "answer"
      : "choose";

  // Restore unfinished follow-up session from sessionStorage so refresh cannot skip it.
  useEffect(() => {
    const loadedOllama = loadOllamaSettings();
    setOllamaSettings(loadedOllama);
    if (loadedOllama.enabled) {
      setAnswerMode("text");
    }
    const saved = loadCurveballSession(sessionId);
    if (!saved) return;
    if (saved.stage === "curveball") {
      setActiveCurveball(saved);
      setCurveballRevealed(true);
    } else if (saved.stage === "ready_for_grading") {
      setGradingPayload(buildCombinedGradingPayload(saved));
    }
  }, [sessionId]);

  // One-click Demo Mode launch when visiting with ?demo=1
  useEffect(() => {
    if (!initialDemo) return;
    setIsDemoMode(true);
    setActivePrLabel(DEMO_PR_LABEL);
    setFilePath(DEMO_FILE_PATH);
    setSourceCode(DEMO_SAMPLE_CODE);
    setDiffChangedLines(null);
    setTopSlices([
      {
        name: "verifySessionAuth",
        startLine: 5,
        endLine: 22,
        complexityScore: 7,
        estimatedTokens: 140,
        code: DEMO_SAMPLE_CODE,
      },
    ]);
    setProbeData(buildDemoProbes(previewRedactedSecrets(DEMO_SAMPLE_CODE).count));
  }, [initialDemo]);

  const resetSession = (): void => {
    clearCurveballSession(sessionId);
    setError(null);
    setProbeData(null);
    setCurveballRevealed(false);
    setConfirmedDefense(null);
    setActiveCurveball(null);
    setGradingPayload(null);
    setGradeResult(null);
    setGradeError(null);
    setFsrsStatus(null);
    setCompletedProofUrl(null);
    setTopSlices([]);
  };

  const launchDemoMode = (): void => {
    resetSession();
    setIsDemoMode(true);
    setPrFiles([]);
    setActivePrLabel(DEMO_PR_LABEL);
    setFilePath(DEMO_FILE_PATH);
    setSourceCode(DEMO_SAMPLE_CODE);
    setDiffChangedLines(null);
    setTopSlices([
      {
        name: "verifySessionAuth",
        startLine: 5,
        endLine: 22,
        complexityScore: 7,
        estimatedTokens: 140,
        code: DEMO_SAMPLE_CODE,
      },
    ]);
    setProbeData(buildDemoProbes(previewRedactedSecrets(DEMO_SAMPLE_CODE).count));
  };

  async function handleLoadPrUrl(event?: FormEvent<HTMLFormElement>): Promise<void> {
    event?.preventDefault();
    setError(null);

    const parsed = parsePrUrl(prUrlInput);
    if (!parsed) {
      setError(
        "That doesn't look like a GitHub PR link. Paste a full URL like https://github.com/owner/repo/pull/42, or click 'Try sample PR'.",
      );
      return;
    }

    setPrLoading(true);
    setIsDemoMode(false);
    try {
      const params = new URLSearchParams({
        owner: parsed.owner,
        repo: parsed.repo,
        pr: String(parsed.prNumber),
      });
      const response = await fetch(`/api/v1/pr/diff?${params.toString()}`);
      if (response.status === 401) {
        throw new Error(
          "Sign in with GitHub to load real pull requests — or click 'Try sample PR' to test with no login.",
        );
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          body.error
            ? `${body.error} Check that the PR link is public (or accessible by your GitHub account) and try again.`
            : "Could not load that PR. Check the URL and make sure the repo is accessible, or try the sample PR.",
        );
      }
      const data = (await response.json()) as {
        owner: string;
        repo: string;
        prNumber: number;
        diff: string;
      };
      const files = extractFilesFromDiff(data.diff);
      if (files.length === 0) {
        throw new Error(
          "No code files found in that PR (only images, lockfiles, or docs changed). Paste a code snippet below or try the sample PR.",
        );
      }
      const first = files[0];
      if (!first) return;
      setPrFiles(files);
      setActivePrLabel(`${data.owner}/${data.repo} #${data.prNumber}`);
      setFilePath(first.filePath);
      setSourceCode(first.code);
      setDiffChangedLines(first.changedLines);
      resetSession();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not fetch that PR. Check your link and try again.",
      );
    } finally {
      setPrLoading(false);
    }
  }

  const updateCurveballState = (next: CurveballSessionState): void => {
    setActiveCurveball(next);
    saveCurveballSession(next);
  };

  const launchCurveballModal = (primary: ConfirmedDefenseResponse): void => {
    if (!probeData) return;
    const t0 = performance.now();
    const targetSlice =
      topSlices.find(
        (s) =>
          probeData.curveball.line_ref >= s.startLine && probeData.curveball.line_ref <= s.endLine,
      ) ?? topSlices[0];
    const nextState: CurveballSessionState = {
      sessionId,
      stage: "curveball",
      curveball: probeData.curveball,
      primaryMode: primary.mode,
      primaryTranscript: primary.transcript,
      curveballMode: "text",
      curveballAnswer: "",
      sliceCode: targetSlice?.code ?? sourceCode,
      sliceStartLine: targetSlice?.startLine ?? 1,
      sliceFilePath: filePath,
      maxDurationSec: CURVEBALL_DEFAULT_DURATION_SEC,
      revealedAtMs: Date.now(),
      revealLatencyMs: Math.round((performance.now() - t0) * 100) / 100,
      completedAtMs: null,
      tabSwitchCount: 0,
      pasteCount: 0,
    };
    saveCurveballSession(nextState);
    setConfirmedDefense(primary);
    setCurveballRevealed(true);
    setActiveCurveball(nextState);
  };

  const astVocabularyTerms = useMemo(
    () =>
      extractAstVocabularyHints(
        topSlices.map((s) => ({
          filePath,
          name: s.name,
          startLine: s.startLine,
          endLine: s.endLine,
          code: s.code,
          complexityScore: s.complexityScore,
        })),
      ),
    [filePath, topSlices],
  );

  async function handleRunPipeline(): Promise<void> {
    if (isDemoMode) {
      launchDemoMode();
      return;
    }

    setRunning(true);
    resetSession();

    try {
      const packed = await sliceFile(filePath, sourceCode, detectedChangedLines, 1500);
      const topTwo = packed.slices.slice(0, 2).map((s) => ({
        name: s.name,
        startLine: s.startLine,
        endLine: s.endLine,
        complexityScore: s.complexityScore,
        estimatedTokens: s.estimatedTokens,
        code: s.code,
      }));

      setTopSlices(topTwo);

      // Local Ollama NDA offline path — 0 cloud LLM requests.
      if (ollamaSettings.enabled) {
        const prompt = buildProbePrompt(
          topTwo.map((s) => ({
            filePath,
            name: s.name,
            startLine: s.startLine,
            endLine: s.endLine,
            complexityScore: s.complexityScore,
            code: redactionPreview.redactedCode,
          })),
        );
        const ollamaOut = await chatWithLocalOllama({
          baseUrl: ollamaSettings.baseUrl,
          model: ollamaSettings.model,
          systemPrompt: prompt.systemInstruction,
          userPrompt: prompt.userPrompt,
          temperature: 0.2,
        });
        const payload = parseProbeGenerationJson(ollamaOut.text);
        const grounding = verifyProbeGrounding(
          payload,
          topTwo.map((s) => ({
            filePath,
            name: s.name,
            startLine: s.startLine,
            endLine: s.endLine,
            code: s.code,
          })),
        );
        setProbeData({
          probes: payload.probes,
          curveball: payload.curveball,
          grounding,
          model: `ollama:${ollamaOut.model}`,
          latencyMs: ollamaOut.latencyMs,
          redactedCount: redactionPreview.count,
        });
        return;
      }

      const byokGeminiKey = await loadByokKey("gemini");
      const probeHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (byokGeminiKey) {
        probeHeaders["X-BYOK-Key"] = byokGeminiKey;
      }
      const response = await fetch("/api/v1/defend/probes", {
        method: "POST",
        headers: probeHeaders,
        body: JSON.stringify({
          slices: topTwo.map((s) => ({
            filePath,
            name: s.name,
            startLine: s.startLine,
            endLine: s.endLine,
            complexityScore: s.complexityScore,
            code: s.code,
          })),
        }),
      });

      if (response.status === 401) {
        throw new Error(
          "No API key found. Add a free Gemini key in Settings, or click 'Try sample PR' for instant demo mode.",
        );
      }

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errBody.error
            ? `${errBody.error} Check your API key in Settings or try again in a moment.`
            : "Could not generate questions. Check your connection or click 'Try sample PR'.",
        );
      }

      const data = (await response.json()) as ProbeResponse;
      setProbeData(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Check your code snippet or try the sample PR.",
      );
    } finally {
      setRunning(false);
    }
  }

  const handleGradeDefense = async (): Promise<void> => {
    if (!gradingPayload) return;

    if (isDemoMode) {
      setGrading(true);
      setGradeError(null);
      await new Promise((r) => setTimeout(r, 350));
      const demoGrade = gradeDemoDefense(
        gradingPayload.primaryDefense.transcript,
        gradingPayload.curveball.answer,
      );
      setGradeResult({
        grade: demoGrade,
        model: "demo-mode",
        temperature: 0,
        latencyMs: 350,
      });
      setGrading(false);
      return;
    }

    setGrading(true);
    setGradeError(null);
    try {
      const slicesToGrade =
        topSlices.length > 0
          ? topSlices.map((s) => ({
              filePath,
              name: s.name,
              startLine: s.startLine,
              endLine: s.endLine,
              complexityScore: s.complexityScore,
              code: s.code,
            }))
          : [
              {
                filePath,
                name: "defenseSlice",
                startLine: 1,
                endLine: sourceCode.split(/\r?\n/).length,
                complexityScore: 0,
                code: sourceCode,
              },
            ];

      // Local Ollama NDA offline grading path — 0 cloud LLM requests.
      if (ollamaSettings.enabled) {
        const prompt = buildGraderPrompt({
          slices: slicesToGrade,
          primaryTranscript: gradingPayload.primaryDefense.transcript,
          primaryMode: "text",
          probes: probeData?.probes,
          curveballQuestion: gradingPayload.curveball.question,
          curveballLineRef: gradingPayload.curveball.lineRef,
          curveballAnswer: gradingPayload.curveball.answer,
        });
        const ollamaOut = await chatWithLocalOllama({
          baseUrl: ollamaSettings.baseUrl,
          model: ollamaSettings.model,
          systemPrompt: prompt.systemInstruction,
          userPrompt: prompt.userPrompt,
          temperature: 0.1,
        });
        const graded = parseAndComputeGrade(ollamaOut.text);
        setGradeResult({
          grade: graded,
          model: `ollama:${ollamaOut.model}`,
          temperature: 0.1,
          latencyMs: ollamaOut.latencyMs,
        });
        if (sessionId !== "pending") {
          void fetch(`/api/v1/sessions/${encodeURIComponent(sessionId)}/complete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "text",
              intentScore: graded.intent_score,
              edgeCaseScore: graded.edge_case_score,
              curveballScore: graded.curveball_score,
              securityScore: graded.security_score,
              weakConcepts: graded.weak_concepts,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { proofUrl?: string | null } | null) => {
              if (d?.proofUrl) setCompletedProofUrl(d.proofUrl);
            })
            .catch(() => undefined);
        }
        return;
      }

      const byokGeminiKey = await loadByokKey("gemini");
      const gradeHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (byokGeminiKey) {
        gradeHeaders["X-BYOK-Key"] = byokGeminiKey;
      }
      const res = await fetch("/api/v1/defend/grade", {
        method: "POST",
        headers: gradeHeaders,
        body: JSON.stringify({
          slices: slicesToGrade,
          primaryTranscript: gradingPayload.primaryDefense.transcript,
          primaryMode: gradingPayload.primaryDefense.mode,
          probes: probeData?.probes,
          curveballQuestion: gradingPayload.curveball.question,
          curveballLineRef: gradingPayload.curveball.lineRef,
          curveballAnswer: gradingPayload.curveball.answer,
          integritySignals: {
            tabSwitchCount: gradingPayload.integritySignals.tabSwitchCount,
            pasteCount: gradingPayload.integritySignals.pasteCount,
          },
        }),
      });

      if (res.status === 401) {
        throw new Error(
          "No API key available to score your answer. Add a free Gemini key in Settings and retry.",
        );
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errBody.error
            ? `${errBody.error} Retry scoring or verify your Gemini key in Settings.`
            : "Could not score your answers right now. Please try again.",
        );
      }

      const data = (await res.json()) as {
        grade: RubricGradePayload;
        model: string;
        temperature: number;
        latencyMs: number;
      };
      setGradeResult(data);

      // Close the GitHub PR loop for real registered sessions.
      if (sessionId !== "pending") {
        void fetch(`/api/v1/sessions/${encodeURIComponent(sessionId)}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: gradingPayload.primaryDefense.mode,
            intentScore: data.grade.intent_score,
            edgeCaseScore: data.grade.edge_case_score,
            curveballScore: data.grade.curveball_score,
            securityScore: data.grade.security_score,
            weakConcepts: data.grade.weak_concepts,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { proofUrl?: string | null } | null) => {
            if (d?.proofUrl) setCompletedProofUrl(d.proofUrl);
          })
          .catch(() => undefined);
      }
    } catch (err) {
      setGradeError(
        err instanceof Error
          ? err.message
          : "Scoring failed. Check your connection and click 'Score my answers' again.",
      );
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <DefenseProgressBar stage={currentStage} />

      {ollamaSettings.enabled && !isDemoMode ? (
        <StatusAlert tone="warning">
          <strong>Offline Ollama mode active</strong> — questions and grading run locally on{" "}
          <code>{ollamaSettings.baseUrl}</code> ({ollamaSettings.model}). Cloud voice upload is
          disabled so no code or audio leaves your device.
        </StatusAlert>
      ) : null}

      {isDemoMode ? (
        <StatusAlert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Demo mode</strong> — practicing on <code>{DEMO_PR_LABEL}</code>. No login or
              API key needed.
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsDemoMode(false);
                setActivePrLabel(null);
                resetSession();
              }}
            >
              Use my own PR
            </Button>
          </div>
        </StatusAlert>
      ) : null}

      {/* Step 1: Choose code */}
      <Card variant="action">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="cd-h3 text-[var(--text)]">Choose code</h2>
          {!isDemoMode ? (
            <Button variant="secondary" onClick={launchDemoMode}>
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Try sample PR</span>
            </Button>
          ) : null}
        </div>

        {/* Single PR URL input separated by hairline divider (no nested card) */}
        <form
          onSubmit={(e) => void handleLoadPrUrl(e)}
          className="mb-5 flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="defend-pr-url" className={fieldLabelClass}>
              GitHub PR URL
            </label>
            <input
              id="defend-pr-url"
              type="text"
              value={prUrlInput}
              onChange={(e) => setPrUrlInput(e.target.value)}
              placeholder="https://github.com/owner/repo/pull/42"
              className={`${fieldInputClass} mt-2`}
            />
          </div>
          <Button type="submit" variant="secondary" loading={prLoading}>
            {!prLoading ? (
              <FileCode2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : null}
            <span>{prLoading ? "Loading PR..." : "Load PR"}</span>
          </Button>
        </form>

        {/* Auto-detected file switcher when a PR has multiple changed files */}
        {prFiles.length > 1 ? (
          <div className="mb-4">
            <label htmlFor="defend-pr-file" className={fieldLabelClass}>
              Detected file ({prFiles.length} changed)
            </label>
            <select
              id="defend-pr-file"
              value={filePath}
              onChange={(e) => {
                const picked = prFiles.find((f) => f.filePath === e.target.value);
                if (!picked) return;
                setFilePath(picked.filePath);
                setSourceCode(picked.code);
                setDiffChangedLines(picked.changedLines);
                resetSession();
              }}
              className={`${fieldInputClass} mt-2 font-mono`}
            >
              {prFiles.map((f) => (
                <option key={f.filePath} value={f.filePath}>
                  {f.filePath} ({f.changedLines.length} changed line
                  {f.changedLines.length === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label htmlFor="defend-code-editor" className={fieldLabelClass}>
              {activePrLabel ? `Code from ${activePrLabel}` : "Code snippet"}
            </label>
            <p className={fieldHintClass}>
              {detectedChangedLines.length} key line(s) detected automatically — no need to enter
              line numbers.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)]">{filePath}</span>
        </div>

        <div className="mt-3">
          <CodeEditor
            id="defend-code-editor"
            value={sourceCode}
            onChange={(next) => {
              setSourceCode(next);
              setDiffChangedLines(null);
            }}
            filePath={filePath}
            changedLines={detectedChangedLines}
            ariaLabel="Code snippet editor"
          />
        </div>

        {redactionPreview.count > 0 ? (
          <div className="mt-4">
            <SecretRedactionBanner
              count={redactionPreview.count}
              previews={redactionPreview.previews}
            />
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            variant={probeData ? "secondary" : "primary"}
            loading={running || (!isDemoMode && !ready)}
            onClick={() => void handleRunPipeline()}
          >
            <span>
              {!isDemoMode && !ready
                ? "Preparing editor..."
                : running
                  ? "Generating questions..."
                  : probeData
                    ? "Restart questions"
                    : "Start defense"}
            </span>
          </Button>
          {!isDemoMode && !probeData ? (
            <Button variant="secondary" onClick={launchDemoMode}>
              Try demo without login
            </Button>
          ) : null}
        </div>

        {error ? (
          <StatusAlert tone="error" className="mt-4">
            {error}
          </StatusAlert>
        ) : null}
      </Card>

      {/* Step 2: Answer */}
      {probeData ? (
        <Card variant="info" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="cd-h3 text-[var(--text)]">Your 3 questions</h3>
            {topSlices[0] ? (
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {topSlices[0].name}()
              </span>
            ) : null}
          </div>

          <ol className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {probeData.probes.map((probe, idx) => (
              <li key={probe.id} className="py-4">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text)]">Question {idx + 1}</span>
                  <span>·</span>
                  <code className="text-[var(--text)]">Line {probe.line_ref}</code>
                  <span>·</span>
                  <span>{probe.focus_area.replace(/_/g, " ")}</span>
                </div>
                <p className="cd-body text-[var(--text)]">{probe.question}</p>
              </li>
            ))}
          </ol>

          <div className="border-t border-[var(--border)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--warning)]">
                <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Surprise follow-up (15 seconds)</span>
              </div>
              <Button variant="secondary" onClick={() => setCurveballRevealed((prev) => !prev)}>
                {curveballRevealed ? (
                  <>
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Peek</span>
                  </>
                )}
              </Button>
            </div>

            {curveballRevealed ? (
              <div className="mt-3 space-y-1 text-sm text-[var(--text)]">
                <code className="text-xs text-[var(--warning)]">
                  Line {probeData.curveball.line_ref}
                </code>
                <p className="cd-body">{probeData.curveball.counterfactual_question}</p>
              </div>
            ) : (
              <p className="cd-body mt-2 text-[var(--text-muted)]">
                Unlocks automatically after you submit your main answer.
              </p>
            )}
          </div>
        </Card>
      ) : null}

      {probeData && !gradingPayload ? (
        <MicTestPanel onChooseText={() => setAnswerMode("text")} />
      ) : null}

      {probeData && !gradingPayload ? (
        <VoiceRecorderPanel
          astVocabularyTerms={astVocabularyTerms}
          preferredMode={ollamaSettings.enabled && !isDemoMode ? "text" : answerMode}
          offlineMode={ollamaSettings.enabled && !isDemoMode}
          onModeChange={setAnswerMode}
          onDefenseConfirmed={(payload) => {
            launchCurveballModal(payload);
          }}
        />
      ) : null}

      {confirmedDefense && !gradingPayload ? (
        <StatusAlert tone="success">
          Answer saved ({confirmedDefense.transcript.split(/\s+/).filter(Boolean).length} words).
          Opening your quick follow-up question.
        </StatusAlert>
      ) : null}

      {activeCurveball && activeCurveball.stage === "curveball" ? (
        <CurveballModal
          session={activeCurveball}
          astVocabularyTerms={astVocabularyTerms}
          offlineMode={ollamaSettings.enabled && !isDemoMode}
          onStateChange={updateCurveballState}
          onSubmit={(finalState) => {
            saveCurveballSession(finalState);
            setActiveCurveball(null);
            setGradingPayload(buildCombinedGradingPayload(finalState));
          }}
        />
      ) : null}

      {gradingPayload && !gradeResult ? (
        <Card variant="action" className="border-[var(--accent-border)] bg-[var(--accent-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--accent)]">
              <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="cd-h3 text-[var(--text)]">Ready to score your answers</h3>
            </div>
            <Button variant="secondary" onClick={resetSession}>
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Start over</span>
            </Button>
          </div>
          <div className="mt-4 grid gap-4 border-t border-[var(--border)] pt-4 text-sm sm:grid-cols-2">
            <div>
              <p className="cd-caption">Main answer</p>
              <p className="mt-1 font-medium text-[var(--text)]">
                {gradingPayload.primaryDefense.mode === "voice" ? "Voice" : "Text"} ·{" "}
                {gradingPayload.primaryDefense.transcript.split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
            <div>
              <p className="cd-caption">Follow-up (Line {gradingPayload.curveball.lineRef})</p>
              <p className="mt-1 font-medium text-[var(--text)]">
                {gradingPayload.curveball.mode === "voice" ? "Voice" : "Text"} ·{" "}
                {gradingPayload.curveball.answer.split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" loading={grading} onClick={() => void handleGradeDefense()}>
              <span>{grading ? "Scoring your answers..." : "See my result"}</span>
            </Button>
          </div>
          {gradeError ? (
            <StatusAlert tone="error" className="mt-4">
              {gradeError}
            </StatusAlert>
          ) : null}
        </Card>
      ) : null}

      {/* Step 3: Result */}
      {completedProofUrl ? (
        <StatusAlert tone="success">
          Your signed badge is ready! View and share it at{" "}
          <a href={completedProofUrl} className="font-semibold underline">
            {completedProofUrl}
          </a>
          .
        </StatusAlert>
      ) : null}
      {gradeResult ? (
        <RubricResultCard
          grade={gradeResult.grade}
          model={gradeResult.model}
          temperature={gradeResult.temperature}
          latencyMs={gradeResult.latencyMs}
          isDemoMode={isDemoMode}
          onTryAgain={isDemoMode ? launchDemoMode : resetSession}
          fsrsStatus={fsrsStatus}
          onSaveWeakConcepts={() => {
            void (async () => {
              setFsrsStatus("Saving...");
              try {
                const res = await fetch("/api/v1/fsrs/cards", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    weakConcepts: gradeResult.grade.weak_concepts,
                    overallScore: gradeResult.grade.overall_score,
                  }),
                });
                if (!res.ok) {
                  setFsrsStatus(
                    res.status === 401
                      ? "Sign in with GitHub to save revision topics."
                      : "Could not save right now — please try again.",
                  );
                  return;
                }
                const data = (await res.json()) as { count?: number };
                setFsrsStatus(`Added ${data.count ?? 0} topic(s) to weekly revision`);
              } catch {
                setFsrsStatus("Network error — check your connection and try again.");
              }
            })();
          }}
        />
      ) : null}
    </div>
  );
}
