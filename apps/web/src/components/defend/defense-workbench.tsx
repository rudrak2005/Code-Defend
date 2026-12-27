"use client";

import { extractAstVocabularyHints } from "@codedefend/rubric";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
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
import { loadByokKey } from "@/lib/byok/key-store";
import { CurveballModal } from "./curveball-modal";
import { RubricResultCard, type RubricGradePayload } from "./rubric-result-card";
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

const SAMPLE_AUTH_PR = [
  "export function getServiceName(): string {",
  "  return 'codedefend';",
  "}",
  "",
  "export async function verifySessionAuth(token: string | undefined, roles: string[]): Promise<boolean> {",
  `  const fallbackSecret = "${["ghp", "_FakeSampleSecretKey9876543210AbCdEf"].join("")}";`,
  "  if (!token || !fallbackSecret) {",
  "    return false;",
  "  }",
  "  try {",
  "    for (const role of roles) {",
  "      if (role === 'admin' || role === 'owner') {",
  "        if (token.startsWith('jwt_') && token.length > 20) {",
  "          return true;",
  "        }",
  "      }",
  "    }",
  "    return false;",
  "  } catch {",
  "    return false;",
  "  }",
  "}",
].join("\n");

export interface DefenseWorkbenchProps {
  sessionId?: string;
}

export function DefenseWorkbench({ sessionId = "pending" }: DefenseWorkbenchProps) {
  const { ready, sliceFile } = useAstParser();
  const [filePath, setFilePath] = useState("src/auth/verify-session.ts");
  const [sourceCode, setSourceCode] = useState(SAMPLE_AUTH_PR);
  const [changedLinesInput, setChangedLinesInput] = useState("2, 6, 12");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topSlices, setTopSlices] = useState<SliceSummary[]>([]);
  const [totalTokens, setTotalTokens] = useState<number>(0);
  const [totalLatencyMs, setTotalLatencyMs] = useState<number | null>(null);
  const [probeData, setProbeData] = useState<ProbeResponse | null>(null);
  const [curveballRevealed, setCurveballRevealed] = useState(false);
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

  // Restore unfinished curveball session from sessionStorage so refresh cannot skip it.
  useEffect(() => {
    const saved = loadCurveballSession(sessionId);
    if (!saved) return;
    if (saved.stage === "curveball") {
      setActiveCurveball(saved);
      setCurveballRevealed(true);
    } else if (saved.stage === "ready_for_grading") {
      setGradingPayload(buildCombinedGradingPayload(saved));
    }
  }, [sessionId]);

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
    setRunning(true);
    setError(null);
    setProbeData(null);
    setCurveballRevealed(false);
    setConfirmedDefense(null);
    setActiveCurveball(null);
    setGradingPayload(null);
    setGradeResult(null);
    setGradeError(null);
    setFsrsStatus(null);
    clearCurveballSession(sessionId);

    const start = performance.now();
    try {
      const changedLines = changedLinesInput
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);

      if (changedLines.length === 0) {
        throw new Error("Enter at least one valid changed line number (e.g., 2, 6, 12).");
      }

      // Stage 1: Off-main-thread WASM Parse + Enclosing Scope Slice + Complexity Ranking
      const packed = await sliceFile(filePath, sourceCode, changedLines, 1500);
      const topTwo = packed.slices.slice(0, 2).map((s) => ({
        name: s.name,
        startLine: s.startLine,
        endLine: s.endLine,
        complexityScore: s.complexityScore,
        estimatedTokens: s.estimatedTokens,
        code: s.code,
      }));

      setTopSlices(topTwo);
      setTotalTokens(packed.totalTokens);

      // Stage 2: Call probe generator (uses encrypted BYOK key from vault when configured)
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

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Probe request failed (${response.status})`);
      }

      const data = (await response.json()) as ProbeResponse;
      setProbeData(data);
      setTotalLatencyMs(Math.round(performance.now() - start));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pipeline failed");
    } finally {
      setRunning(false);
    }
  }

  const handleGradeDefense = async (): Promise<void> => {
    if (!gradingPayload) return;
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

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Grading failed (${res.status})`);
      }

      const data = (await res.json()) as {
        grade: RubricGradePayload;
        model: string;
        temperature: number;
        latencyMs: number;
      };
      setGradeResult(data);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : "Failed to grade defense");
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-base font-semibold">
              Week 2 Pipeline: WASM AST → Rank → Redact → 3 Probes + Curveball
            </h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              ready ? "bg-emerald-950/60 text-emerald-300" : "bg-amber-950/60 text-amber-300"
            }`}
          >
            {ready ? "WASM Worker Ready" : "Loading WASM Worker..."}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-[var(--muted-foreground)] sm:col-span-2">
            File Path (.ts, .tsx, .js, .py)
            <input
              type="text"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
            />
          </label>
          <label className="text-xs text-[var(--muted-foreground)]">
            Changed Lines
            <input
              type="text"
              value={changedLinesInput}
              onChange={(e) => setChangedLinesInput(e.target.value)}
              placeholder="2, 6, 12"
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--muted)] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[var(--primary)]"
            />
          </label>
        </div>

        <label className="mt-3 block text-xs text-[var(--muted-foreground)]">
          Source Code (parsed locally in browser Web Worker — zero raw code stored)
          <textarea
            rows={10}
            value={sourceCode}
            onChange={(e) => setSourceCode(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-zinc-950 p-3 font-mono text-xs text-zinc-200 outline-none focus:border-[var(--primary)]"
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRunPipeline()}
            disabled={!ready || running}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{running ? "Analyzing & Generating Probes..." : "Start 60s Defense"}</span>
          </button>

          {totalLatencyMs !== null ? (
            <span className="text-xs text-[var(--muted-foreground)]">
              End-to-end: <strong className="text-emerald-300">{totalLatencyMs} ms</strong> (target
              &lt; 4000 ms)
            </span>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="mt-3 text-xs text-red-400">
            {error}
          </p>
        ) : null}
      </section>

      {topSlices.length > 0 ? (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
          <h3 className="mb-3 text-sm font-semibold text-zinc-100">
            Top Ranked AST Functions ({totalTokens} / 1500 tokens)
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {topSlices.map((s) => (
              <div
                key={`${s.name}-${s.startLine}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--muted)] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="font-semibold text-emerald-300">{s.name}</code>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                    Score: {s.complexityScore}
                  </span>
                </div>
                <p className="mt-1 text-[var(--muted-foreground)]">
                  Lines {s.startLine}–{s.endLine} · ~{s.estimatedTokens} tokens
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {probeData ? (
        <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
              <h3 className="text-base font-semibold">3 Surgical Probes</h3>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/60 px-2.5 py-0.5 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Grounding: {Math.round(probeData.grounding.groundingScore * 100)}%
              </span>
              <span className="rounded-full bg-amber-950/60 px-2.5 py-0.5 text-amber-300">
                Secrets Redacted: {probeData.redactedCount}
              </span>
              <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-zinc-300">
                {probeData.model}
              </span>
            </div>
          </div>

          <ol className="space-y-3">
            {probeData.probes.map((probe, idx) => (
              <li
                key={probe.id}
                className="rounded-lg border border-[var(--border)] bg-[var(--muted)] p-4"
              >
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[var(--primary)]">Q{idx + 1}</span>
                  <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-300">
                    L{probe.line_ref}
                  </code>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300">
                    {probe.focus_area.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="text-sm text-zinc-100">{probe.question}</p>
              </li>
            ))}
          </ol>

          <div className="rounded-lg border border-amber-800/50 bg-amber-950/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <Lock className="h-4 w-4" />
                <span>Hidden 15-Second AST Curveball</span>
              </div>
              <button
                type="button"
                onClick={() => setCurveballRevealed((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-700/60 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-900/30"
              >
                {curveballRevealed ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Reveal Curveball
                  </>
                )}
              </button>
            </div>

            {curveballRevealed ? (
              <div className="mt-3 space-y-1 text-sm text-zinc-100">
                <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-xs text-amber-300">
                  L{probeData.curveball.line_ref}
                </code>
                <p className="mt-1">{probeData.curveball.counterfactual_question}</p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                Pre-generated and locked until you submit your primary 60-second answer (zero extra
                LLM wait).
              </p>
            )}
          </div>
        </section>
      ) : null}

      {probeData ? (
        <VoiceRecorderPanel
          astVocabularyTerms={astVocabularyTerms}
          onDefenseConfirmed={(payload) => {
            launchCurveballModal(payload);
          }}
        />
      ) : null}

      {confirmedDefense && !gradingPayload ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-800/60 bg-emerald-950/30 p-4 text-xs text-emerald-200"
        >
          Defense transcript confirmed ({confirmedDefense.mode} mode ·{" "}
          {confirmedDefense.transcript.split(/\s+/).filter(Boolean).length} words
          {confirmedDefense.model ? ` · ${confirmedDefense.model}` : ""}). Hidden 15-second AST
          curveball launched!
        </div>
      ) : null}

      {activeCurveball && activeCurveball.stage === "curveball" ? (
        <CurveballModal
          session={activeCurveball}
          astVocabularyTerms={astVocabularyTerms}
          onStateChange={updateCurveballState}
          onSubmit={(finalState) => {
            saveCurveballSession(finalState);
            setActiveCurveball(null);
            setGradingPayload(buildCombinedGradingPayload(finalState));
          }}
        />
      ) : null}

      {gradingPayload ? (
        <section className="rounded-xl border border-emerald-700/70 bg-emerald-950/20 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <h3 className="text-base font-semibold">
                Defense + Curveball Ready for 4-Axis Rubric Grading (Day 18)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                clearCurveballSession(sessionId);
                setGradingPayload(null);
                setActiveCurveball(null);
                setConfirmedDefense(null);
                setGradeResult(null);
                setGradeError(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-zinc-300 hover:bg-[var(--muted)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Session
            </button>
          </div>
          <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-[var(--border)] bg-zinc-950/70 p-3">
              <p className="text-[var(--muted-foreground)]">Primary Defense</p>
              <p className="mt-1 font-medium text-zinc-100">
                {gradingPayload.primaryDefense.mode} ·{" "}
                {gradingPayload.primaryDefense.transcript.split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-zinc-950/70 p-3">
              <p className="text-[var(--muted-foreground)]">
                Curveball (L{gradingPayload.curveball.lineRef})
              </p>
              <p className="mt-1 font-medium text-zinc-100">
                {gradingPayload.curveball.mode} ·{" "}
                {gradingPayload.curveball.answer.split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-zinc-950/70 p-3">
              <p className="text-[var(--muted-foreground)]">Reveal & Soft Signals</p>
              <p className="mt-1 font-medium text-zinc-100">
                {gradingPayload.integritySignals.revealLatencyMs} ms · tabs:{" "}
                {gradingPayload.integritySignals.tabSwitchCount} · pastes:{" "}
                {gradingPayload.integritySignals.pasteCount}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={grading}
              onClick={() => void handleGradeDefense()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
            >
              {grading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{grading ? "Grading 4-Axis Rubric..." : "Grade Defense (4-Axis Rubric)"}</span>
            </button>
            {gradeError ? (
              <span role="alert" className="text-xs text-red-400">
                {gradeError}
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      {gradeResult ? (
        <RubricResultCard
          grade={gradeResult.grade}
          model={gradeResult.model}
          temperature={gradeResult.temperature}
          latencyMs={gradeResult.latencyMs}
          fsrsStatus={fsrsStatus}
          onSaveWeakConcepts={() => {
            void (async () => {
              setFsrsStatus("Scheduling...");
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
                  setFsrsStatus(res.status === 401 ? "Sign in to save cards" : "Failed to save");
                  return;
                }
                const data = (await res.json()) as { count?: number };
                setFsrsStatus(`Scheduled ${data.count ?? 0} concept card(s)`);
              } catch {
                setFsrsStatus("Failed to save");
              }
            })();
          }}
        />
      ) : null}
    </div>
  );
}
