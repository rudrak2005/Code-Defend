"use client";

import { ArrowRight, CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface RubricGradePayload {
  intent_score: number;
  edge_case_score: number;
  curveball_score: number;
  security_score: number;
  overall_score: number;
  passed: boolean;
  weak_concepts: string[];
  feedback_bullets: string[];
  area_reasons?: {
    intent?: string;
    edge_case?: string;
    curveball?: string;
    security?: string;
  };
  sample_answer?: string;
}

export interface RubricResultCardProps {
  grade: RubricGradePayload;
  model: string;
  temperature: number;
  latencyMs: number;
  onSaveWeakConcepts?: () => void;
  fsrsStatus?: string | null;
  onTryAgain?: () => void;
  isDemoMode?: boolean;
}

interface AxisRow {
  label: string;
  weight: string;
  score: number;
  reason?: string;
  gateNote?: string;
}

function getBarColor(score: number): string {
  if (score >= 75) return "var(--accent)";
  if (score >= 60) return "var(--warning)";
  return "var(--danger)";
}

export function RubricResultCard({
  grade,
  onSaveWeakConcepts,
  fsrsStatus,
  onTryAgain,
  isDemoMode = false,
}: RubricResultCardProps) {
  const axes: AxisRow[] = [
    {
      label: "Intent and data flow",
      weight: "25%",
      score: grade.intent_score,
      reason: grade.area_reasons?.intent,
    },
    {
      label: "Edge cases and failures",
      weight: "25%",
      score: grade.edge_case_score,
      reason: grade.area_reasons?.edge_case,
    },
    {
      label: "Follow-up question",
      weight: "30%",
      score: grade.curveball_score,
      reason: grade.area_reasons?.curveball,
      gateNote: grade.curveball_score < 60 ? "Needs 60+" : "Passed",
    },
    {
      label: "Tradeoffs and security",
      weight: "20%",
      score: grade.security_score,
      reason: grade.area_reasons?.security,
    },
  ];

  return (
    <Card
      variant="stat"
      aria-label="Defense score breakdown"
      className={
        grade.passed
          ? "border-[var(--accent-border)] bg-[var(--accent-surface)]"
          : "border-[var(--danger-border)] bg-[var(--danger-surface)]"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="flex items-center gap-3">
          {grade.passed ? (
            <CheckCircle2
              className="h-6 w-6 shrink-0 text-[var(--accent)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <XCircle
              className="h-6 w-6 shrink-0 text-[var(--danger)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <div>
            <h3 className="cd-h2 text-[var(--text)]">
              {grade.passed ? "You passed" : "Almost there — try again"}
            </h3>
            <p className="cd-body mt-1 text-[var(--text-muted)]">
              Pass mark: 75+ overall and 60+ on the follow-up. English and Hinglish accepted.
            </p>
          </div>
        </div>

        <div className="text-right">
          <div className="font-mono text-4xl font-bold text-[var(--text)]">
            {grade.overall_score}
            <span className="text-base font-normal text-[var(--text-muted)]">/100</span>
          </div>
        </div>
      </div>

      {/* Score per area + why (flat grid, no nested bordered cards) */}
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        {axes.map((axis) => (
          <div key={axis.label}>
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-[var(--text)]">
                {axis.label} <span className="text-[var(--text-muted)]">({axis.weight})</span>
              </span>
              <span className="font-mono font-bold text-[var(--text)]">{axis.score}</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--background)]">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(0, Math.min(100, axis.score))}%`,
                  backgroundColor: getBarColor(axis.score),
                }}
              />
            </div>
            {axis.reason ? (
              <p className="cd-caption mt-2 text-[var(--text-muted)]">{axis.reason}</p>
            ) : null}
            {axis.gateNote ? (
              <p
                className={cn(
                  "mt-1 text-xs font-medium",
                  grade.curveball_score >= 60 ? "text-[var(--accent)]" : "text-[var(--danger)]",
                )}
              >
                Follow-up gate: {axis.gateNote}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {grade.feedback_bullets.length > 0 ? (
        <div className="mt-6 border-t border-[var(--border)] pt-5">
          <h4 className="mb-2 text-sm font-semibold text-[var(--text)]">Why you got this score</h4>
          <ul className="cd-body list-disc space-y-1.5 pl-5 text-[var(--text-muted)]">
            {grade.feedback_bullets.map((bullet, idx) => (
              <li key={idx}>{bullet}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {grade.sample_answer ? (
        <div className="mt-6 border-t border-[var(--border)] pt-5">
          <h4 className="mb-2 text-sm font-semibold text-[var(--text)]">Better sample answer</h4>
          <p className="cd-body text-[var(--text-muted)]">{grade.sample_answer}</p>
        </div>
      ) : null}

      {grade.weak_concepts.length > 0 ? (
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-5 text-sm">
          <span className="text-[var(--text-muted)]">
            Topics for weekly revision:{" "}
            <span className="text-[var(--text)]">
              {grade.weak_concepts.map((t) => t.replace(/-/g, " ")).join(", ")}
            </span>
          </span>
          {onSaveWeakConcepts && !isDemoMode ? (
            <Button variant="secondary" onClick={onSaveWeakConcepts} className="ml-auto">
              Add to weekly revision
            </Button>
          ) : null}
          {fsrsStatus ? <span className="text-xs text-[var(--accent)]">{fsrsStatus}</span> : null}
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-5">
        {isDemoMode ? (
          <a href="/auth/github" className={cn(buttonVariants({ variant: "primary" }))}>
            <span>Sign in to save your signed badge</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        ) : (
          <Link href="/dashboard" className={cn(buttonVariants({ variant: "primary" }))}>
            <span>Go to dashboard</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        )}

        {onTryAgain ? (
          <Button variant="secondary" onClick={onTryAgain}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Try another PR</span>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
