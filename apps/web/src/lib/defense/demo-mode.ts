import type { RubricGradePayload } from "@/components/defend/rubric-result-card";
import { autoDetectChangedLines } from "./diff-auto-detect";

export const DEMO_PR_LABEL = "demo/auth-service #42";
export const DEMO_FILE_PATH = "src/auth/verify-session.ts";

export const DEMO_SAMPLE_CODE = [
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

export const DEMO_CHANGED_LINES = autoDetectChangedLines(DEMO_SAMPLE_CODE, 4);

export interface DemoProbeResponse {
  probes: Array<{
    id: string;
    line_ref: number;
    question: string;
    focus_area: string;
  }>;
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

export function buildDemoProbes(redactedCount: number): DemoProbeResponse {
  return {
    probes: [
      {
        id: "demo-q1",
        line_ref: 6,
        question:
          "Why is fallbackSecret hardcoded here instead of read from an environment variable, and what risk does that create?",
        focus_area: "security_risk",
      },
      {
        id: "demo-q2",
        line_ref: 12,
        question:
          "What happens if roles is empty, contains 'ADMIN' in uppercase, or includes both 'viewer' and 'admin'?",
        focus_area: "edge_cases",
      },
      {
        id: "demo-q3",
        line_ref: 13,
        question:
          "Is checking token.startsWith('jwt_') and token.length > 20 enough to verify a real user session?",
        focus_area: "intent_and_tradeoffs",
      },
    ],
    curveball: {
      line_ref: 7,
      counterfactual_question:
        "If someone passes a fake token 'jwt_12345678901234567890' with role 'admin', what does this function return — and how would you fix it?",
    },
    grounding: {
      grounded: true,
      groundingScore: 1,
      passedChecks: 3,
      totalChecks: 3,
      invalidLineRefs: [],
      hallucinatedIdentifiers: [],
    },
    model: "demo-mode",
    latencyMs: 120,
    redactedCount,
  };
}

export const DEMO_SAMPLE_ANSWER =
  "This function checks whether a user has an admin or owner role and a token that starts with 'jwt_' and is longer than 20 characters. It has two serious security gaps: first, fallbackSecret is hardcoded in source code instead of loaded from an environment secret, so anyone reading the repo can see it; second, checking only the string prefix and length does not verify a real JWT signature or expiration. On empty or non-admin roles, or an undefined token, it returns false (and role checks are case-sensitive). To make it production-safe, I would verify the JWT cryptographically with a secret from env/KMS, check expiry, and log failures inside the catch block instead of silently swallowing them.";

function clampScore(value: number): number {
  return Math.max(20, Math.min(98, Math.round(value)));
}

/**
 * Deterministic client-side grading used in zero-login Demo Mode.
 */
export function gradeDemoDefense(
  primaryTranscript: string,
  curveballAnswer: string,
): RubricGradePayload {
  const main = primaryTranscript.toLowerCase();
  const follow = curveballAnswer.toLowerCase();
  const combined = `${main} ${follow}`;
  const mainWords = main.split(/\s+/).filter(Boolean).length;
  const followWords = follow.split(/\s+/).filter(Boolean).length;

  const hasIntent = /(role|admin|owner|token|auth|session|check|verify|return|access|login)/.test(
    main,
  );
  const hasEdgeCases =
    /(empty|undefined|null|case|uppercase|error|catch|false|length|short|invalid|missing|khali|galat)/.test(
      combined,
    );
  const hasSecurity =
    /(secret|hardcode|env|environment|signature|verify|jwt|fake|bypass|leak|expire|expiry|kms|token)/.test(
      combined,
    );
  const hasFollowTrue = /(true|pass|allow|accept|grant|bypass|ha|yes)/.test(follow);
  const hasFollowFix = /(verify|signature|sign|secret|env|jwt|library|decode|expir|fix|check)/.test(
    follow,
  );

  const intentScore = clampScore(
    (mainWords >= 12 ? 62 : 45) + (hasIntent ? 22 : 0) + (mainWords >= 30 ? 8 : 0),
  );
  const edgeCaseScore = clampScore(
    (mainWords >= 10 ? 52 : 40) + (hasEdgeCases ? 28 : 0) + (combined.includes("catch") ? 8 : 0),
  );
  const curveballScore = clampScore(
    (followWords >= 5 ? 48 : 35) + (hasFollowTrue ? 24 : 0) + (hasFollowFix ? 20 : 0),
  );
  const securityScore = clampScore(
    (mainWords >= 10 ? 48 : 38) +
      (hasSecurity ? 30 : 0) +
      (/(hardcode|env|signature)/.test(combined) ? 14 : 0),
  );

  const overallScore = Math.round(
    intentScore * 0.25 + edgeCaseScore * 0.25 + curveballScore * 0.3 + securityScore * 0.2,
  );
  const passed = overallScore >= 75 && curveballScore >= 60;

  const weakConcepts: string[] = [];
  if (securityScore < 75) weakConcepts.push("secret-management");
  if (edgeCaseScore < 75) weakConcepts.push("edge-case-handling");
  if (curveballScore < 65) weakConcepts.push("token-verification");
  if (intentScore < 70) weakConcepts.push("control-flow");

  const feedbackBullets: string[] = [];
  feedbackBullets.push(
    hasIntent
      ? "You clearly explained the role check and token check flow."
      : "Next time, start with a one-sentence summary of what the function allows or blocks.",
  );
  feedbackBullets.push(
    hasSecurity
      ? "Good catch pointing out the security weakness with hardcoded secrets or weak token checks."
      : "Call out that fallbackSecret should come from env/KMS and prefix/length checks do not verify a real JWT.",
  );
  feedbackBullets.push(
    hasFollowTrue && hasFollowFix
      ? "Strong follow-up: you spotted that the fake token returns true and named the fix."
      : "For the follow-up: because the token starts with 'jwt_' and has length > 20, the function returns true — verifying the signature fixes it.",
  );

  return {
    intent_score: intentScore,
    edge_case_score: edgeCaseScore,
    curveball_score: curveballScore,
    security_score: securityScore,
    overall_score: overallScore,
    passed,
    weak_concepts: weakConcepts,
    feedback_bullets: feedbackBullets,
    area_reasons: {
      intent: hasIntent
        ? "Covered the core goal: allowing admin/owner tokens that pass the check."
        : "Mention who gets access (admin/owner) and when false is returned.",
      edge_case: hasEdgeCases
        ? "Addressed missing, empty, or unexpected inputs."
        : "Explain what happens for undefined tokens, empty roles, or uppercase 'ADMIN'.",
      curveball:
        hasFollowTrue && hasFollowFix
          ? "Correctly traced the fake token returning true and proposed signature verification."
          : "Trace the fake 'jwt_...' string step by step and explain why it slips through.",
      security: hasSecurity
        ? "Identified the risk of hardcoded credentials or unchecked token signatures."
        : "Hardcoding fallbackSecret and skipping signature verification lets attackers forge access.",
    },
    sample_answer: DEMO_SAMPLE_ANSWER,
  };
}
