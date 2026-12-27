"use client";

import { CheckCircle2, ShieldAlert, Tag, XCircle } from "lucide-react";

export interface RubricGradePayload {
  intent_score: number;
  edge_case_score: number;
  curveball_score: number;
  security_score: number;
  overall_score: number;
  passed: boolean;
  weak_concepts: string[];
  feedback_bullets: string[];
}

export interface RubricResultCardProps {
  grade: RubricGradePayload;
  model: string;
  temperature: number;
  latencyMs: number;
  onSaveWeakConcepts?: () => void;
  fsrsStatus?: string | null;
}

interface AxisRow {
  label: string;
  weight: string;
  score: number;
  gateNote?: string;
}

function getBarColor(score: number): string {
  if (score >= 75) return "bg-emerald-500";
  if (score >= 60) return "bg-amber-400";
  return "bg-red-500";
}

export function RubricResultCard({
  grade,
  model,
  temperature,
  latencyMs,
  onSaveWeakConcepts,
  fsrsStatus,
}: RubricResultCardProps) {
  const axes: AxisRow[] = [
    { label: "Intent & Data Flow", weight: "25%", score: grade.intent_score },
    { label: "Edge Cases & Failures", weight: "25%", score: grade.edge_case_score },
    {
      label: "Debugging Curveball",
      weight: "30%",
      score: grade.curveball_score,
      gateNote: grade.curveball_score < 60 ? "Gate < 60" : "Gate ≥ 60",
    },
    { label: "Tradeoffs & Security", weight: "20%", score: grade.security_score },
  ];

  return (
    <section
      aria-label="4-axis rubric grading result"
      className={`rounded-xl border p-6 ${
        grade.passed ? "border-emerald-700/70 bg-emerald-950/20" : "border-red-800/70 bg-red-950/20"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="flex items-center gap-3">
          {grade.passed ? (
            <CheckCircle2 className="h-7 w-7 text-emerald-400" />
          ) : (
            <XCircle className="h-7 w-7 text-red-400" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-zinc-100">
                {grade.passed ? "VERIFIED UNDERSTANDING" : "NEEDS ANOTHER PASS"}
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  grade.passed ? "bg-emerald-900/70 text-emerald-200" : "bg-red-900/70 text-red-200"
                }`}
              >
                {grade.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">
              Pass rule: Overall ≥ 75 AND Curveball ≥ 60 · Hinglish / accent 0-penalty enforced
            </p>
          </div>
        </div>

        <div className="text-right">
          <div className="font-mono text-3xl font-extrabold text-zinc-100">
            {grade.overall_score}
            <span className="text-base font-normal text-[var(--muted-foreground)]">/100</span>
          </div>
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {model} · temp {temperature} · {latencyMs} ms
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {axes.map((axis) => (
          <div
            key={axis.label}
            className="rounded-lg border border-[var(--border)] bg-zinc-950/70 p-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-200">
                {axis.label} <span className="text-[var(--muted-foreground)]">({axis.weight})</span>
              </span>
              <span className="font-mono font-semibold text-zinc-100">{axis.score}</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all ${getBarColor(axis.score)}`}
                style={{ width: `${Math.max(0, Math.min(100, axis.score))}%` }}
              />
            </div>
            {axis.gateNote ? (
              <p
                className={`mt-1 text-[10px] ${
                  grade.curveball_score >= 60 ? "text-emerald-300" : "text-red-300"
                }`}
              >
                {axis.gateNote}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {grade.feedback_bullets.length > 0 ? (
        <div className="mt-5">
          <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-300">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--primary)]" />
            Judge Feedback
          </h4>
          <ul className="space-y-1.5 text-sm text-zinc-200">
            {grade.feedback_bullets.map((bullet, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="text-[var(--primary)]">•</span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {grade.weak_concepts.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 text-[var(--muted-foreground)]">
            <Tag className="h-3.5 w-3.5" />
            FSRS weak concepts:
          </span>
          {grade.weak_concepts.map((tag) => (
            <code
              key={tag}
              className="rounded-md border border-amber-700/60 bg-amber-950/30 px-2 py-0.5 text-amber-200"
            >
              {tag}
            </code>
          ))}
          {onSaveWeakConcepts ? (
            <button
              type="button"
              onClick={onSaveWeakConcepts}
              className="ml-auto cursor-pointer rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-[var(--muted)]"
            >
              Schedule in FSRS
            </button>
          ) : null}
          {fsrsStatus ? <span className="text-[11px] text-emerald-300">{fsrsStatus}</span> : null}
        </div>
      ) : null}
    </section>
  );
}
