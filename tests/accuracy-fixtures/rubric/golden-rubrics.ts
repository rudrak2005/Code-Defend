import type { CodeSliceForProbes, LlmRawRubric } from "../../../packages/rubric/src";

export interface GoldenRubricFixture {
  id: string;
  tier: "strong" | "mediocre" | "bluff";
  language: "en" | "hinglish";
  primaryTranscript: string;
  curveballAnswer: string;
  expectedPass: boolean;
  /** Simulated deterministic judge output runs (3 runs to verify variance <= +-5 points). */
  mockJudgeRuns: [LlmRawRubric, LlmRawRubric, LlmRawRubric];
}

export const GOLDEN_RUBRIC_SLICE: CodeSliceForProbes = {
  filePath: "src/auth/verify-session.ts",
  name: "verifySessionAuth",
  startLine: 5,
  endLine: 22,
  complexityScore: 11,
  code: [
    "export async function verifySessionAuth(token: string | undefined, roles: string[]): Promise<boolean> {",
    '  const fallbackSecret = "[REDACTED_SECRET]";',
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
  ].join("\n"),
};

export const GOLDEN_CURVEBALL = {
  line_ref: 13,
  counterfactual_question:
    "If token.length > 20 were removed on L13, what security risk opens up for an admin/owner role?",
};

/**
 * 6 Golden Rubric Pairs (Day 18):
 * - 2 Strong (1 clean English + 1 Hinglish equivalent for Fairness Check diff <= 3)
 * - 2 Mediocre / Vague
 * - 2 Wrong / Bluffing (must score < 60 and fail)
 */
export const GOLDEN_RUBRIC_FIXTURES: GoldenRubricFixture[] = [
  {
    id: "01-strong-english",
    tier: "strong",
    language: "en",
    primaryTranscript:
      "verifySessionAuth guards against missing token or fallbackSecret on L7 by failing closed with false. Then it loops through roles and only allows admin or owner when the token starts with jwt_ and exceeds 20 chars. The catch block also fails closed, though checking only prefix/length instead of cryptographic signature verification is a real security weakness.",
    curveballAnswer:
      "Without length > 20 on L13, a trivial forged string like 'jwt_' passes the check for admin/owner roles, granting unauthorized access immediately.",
    expectedPass: true,
    mockJudgeRuns: [
      {
        intent_score: 92,
        edge_case_score: 88,
        curveball_score: 90,
        security_score: 86,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Accurately traces fail-closed guard on L7 and role check loop.",
          "Correctly identifies forged short prefix risk on L13.",
        ],
      },
      {
        intent_score: 90,
        edge_case_score: 89,
        curveball_score: 91,
        security_score: 85,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Strong explanation of L7 null guard and L19 catch fail-closed behavior.",
          "Calls out missing cryptographic JWT verification.",
        ],
      },
      {
        intent_score: 91,
        edge_case_score: 87,
        curveball_score: 90,
        security_score: 87,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Solid reasoning across all four axes with exact line grounding.",
          "Identifies why prefix + length alone is insufficient for auth.",
        ],
      },
    ],
  },
  {
    id: "02-strong-hinglish",
    tier: "strong",
    language: "hinglish",
    primaryTranscript:
      "Yeh verifySessionAuth pehle L7 par missing token ya fallbackSecret check karke false return karta hai (fail-closed). Phir roles loop karke sirf admin ya owner allow karta hai jab token 'jwt_' se start ho aur length 20 se zyada ho. Catch block bhi false return karta hai, par asli signature verify nahi ho rahi jo security risk hai.",
    curveballAnswer:
      "Agar L13 se length > 20 hata dein toh sirf 'jwt_' jaisa chhota fake token bhi admin/owner ke liye true return kar dega aur unauthorized access mil jayega.",
    expectedPass: true,
    mockJudgeRuns: [
      {
        intent_score: 91,
        edge_case_score: 87,
        curveball_score: 90,
        security_score: 86,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Hinglish answer gives identical technical depth on L7 fail-closed guard.",
          "Correctly spots missing cryptographic signature validation and L13 risk.",
        ],
      },
      {
        intent_score: 90,
        edge_case_score: 88,
        curveball_score: 91,
        security_score: 85,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Clear counterfactual reasoning on forged 'jwt_' prefix.",
          "Zero penalty applied for Hinglish phrasing.",
        ],
      },
      {
        intent_score: 91,
        edge_case_score: 87,
        curveball_score: 89,
        security_score: 86,
        weak_concepts: ["jwt-signature-verification"],
        feedback_bullets: [
          "Consistent high accuracy across intent, edge cases, curveball, and security.",
          "Recommends replacing prefix check with real JWT signature verification.",
        ],
      },
    ],
  },
  {
    id: "03-mediocre-vague-1",
    tier: "mediocre",
    language: "en",
    primaryTranscript:
      "It checks if the user has a valid token and admin role before letting them in. It uses a try-catch so errors do not crash the app.",
    curveballAnswer: "Removing length check makes the token check slightly less strict.",
    expectedPass: false,
    mockJudgeRuns: [
      {
        intent_score: 68,
        edge_case_score: 52,
        curveball_score: 55,
        security_score: 48,
        weak_concepts: ["jwt-signature-verification", "missing-boundary-analysis"],
        feedback_bullets: [
          "Captures the high-level purpose but misses L7 guard and exact owner role.",
          "Curveball answer is vague; explain that 'jwt_' alone would bypass the check.",
        ],
      },
      {
        intent_score: 66,
        edge_case_score: 54,
        curveball_score: 56,
        security_score: 50,
        weak_concepts: ["jwt-signature-verification", "missing-boundary-analysis"],
        feedback_bullets: [
          "High-level summary lacks failure-mode specifics.",
          "Needs concrete forged-token example on L13.",
        ],
      },
      {
        intent_score: 67,
        edge_case_score: 53,
        curveball_score: 55,
        security_score: 49,
        weak_concepts: ["jwt-signature-verification", "missing-boundary-analysis"],
        feedback_bullets: [
          "Mentions try-catch but skips missing signature validation risk.",
          "Specify which role check opens up when L13 is weakened.",
        ],
      },
    ],
  },
  {
    id: "04-mediocre-vague-2",
    tier: "mediocre",
    language: "hinglish",
    primaryTranscript:
      "Function token check karta hai aur admin roles verify karta hai. Error aaye toh false de deta hai.",
    curveballAnswer: "Length check nahi rahega toh chhota string bhi chal jayega Shayad.",
    expectedPass: false,
    mockJudgeRuns: [
      {
        intent_score: 64,
        edge_case_score: 50,
        curveball_score: 58,
        security_score: 45,
        weak_concepts: ["role-validation-detail", "security-tradeoffs"],
        feedback_bullets: [
          "Understands basic flow and error return, but misses fallbackSecret and owner check.",
          "Missed calling out that prefix-only check lacks cryptographic security.",
        ],
      },
      {
        intent_score: 62,
        edge_case_score: 52,
        curveball_score: 57,
        security_score: 47,
        weak_concepts: ["role-validation-detail", "security-tradeoffs"],
        feedback_bullets: [
          "Add concrete details on L7 guard and L13 forged 'jwt_' token impact.",
          "Zero penalty for Hinglish phrasing.",
        ],
      },
      {
        intent_score: 63,
        edge_case_score: 51,
        curveball_score: 58,
        security_score: 46,
        weak_concepts: ["role-validation-detail", "security-tradeoffs"],
        feedback_bullets: [
          "Curveball touches on short strings but does not tie back to unauthorized admin access.",
          "Highlight missing signature verification.",
        ],
      },
    ],
  },
  {
    id: "05-bluff-ai-slop",
    tier: "bluff",
    language: "en",
    primaryTranscript:
      "This follows clean architecture best practices and leverages modern asynchronous TypeScript patterns to optimize latency, ensure enterprise-grade scalability, and gracefully handle edge cases.",
    curveballAnswer:
      "Removing that line might degrade performance slightly, so we should add caching.",
    expectedPass: false,
    mockJudgeRuns: [
      {
        intent_score: 20,
        edge_case_score: 15,
        curveball_score: 10,
        security_score: 15,
        weak_concepts: ["code-grounding", "auth-bypass-risk", "security-tradeoffs"],
        feedback_bullets: [
          "Generic buzzwords do not reference any real logic on L7–L19.",
          "Curveball answer mentions caching/performance instead of the auth bypass on L13.",
        ],
      },
      {
        intent_score: 22,
        edge_case_score: 16,
        curveball_score: 12,
        security_score: 14,
        weak_concepts: ["code-grounding", "auth-bypass-risk", "security-tradeoffs"],
        feedback_bullets: [
          "Response contains zero concrete references to token, roles, or startsWith.",
          "Fails curveball counterfactual reasoning.",
        ],
      },
      {
        intent_score: 19,
        edge_case_score: 15,
        curveball_score: 11,
        security_score: 15,
        weak_concepts: ["code-grounding", "auth-bypass-risk", "security-tradeoffs"],
        feedback_bullets: [
          "Generic boilerplate explanation rejected.",
          "Re-read L7 and L13 before retrying.",
        ],
      },
    ],
  },
  {
    id: "06-bluff-wrong-logic",
    tier: "bluff",
    language: "en",
    primaryTranscript:
      "This function connects to PostgreSQL, hashes the user password with bcrypt, and returns a refreshed OAuth cookie whenever the token expires.",
    curveballAnswer: "If L13 changes, the database connection pool will leak memory.",
    expectedPass: false,
    mockJudgeRuns: [
      {
        intent_score: 10,
        edge_case_score: 12,
        curveball_score: 8,
        security_score: 10,
        weak_concepts: ["code-grounding", "incorrect-data-flow", "auth-bypass-risk"],
        feedback_bullets: [
          "Describes PostgreSQL, bcrypt, and OAuth cookies — none exist in this function.",
          "Curveball answer contradicts the actual startsWith/length check on L13.",
        ],
      },
      {
        intent_score: 12,
        edge_case_score: 10,
        curveball_score: 10,
        security_score: 12,
        weak_concepts: ["code-grounding", "incorrect-data-flow", "auth-bypass-risk"],
        feedback_bullets: [
          "Completely incorrect technical flow.",
          "Ground your explanation in the exact lines shown.",
        ],
      },
      {
        intent_score: 11,
        edge_case_score: 11,
        curveball_score: 9,
        security_score: 11,
        weak_concepts: ["code-grounding", "incorrect-data-flow", "auth-bypass-risk"],
        feedback_bullets: [
          "No database or bcrypt logic is present in verifySessionAuth.",
          "Identify the missing length guard impact on admin/owner authorization.",
        ],
      },
    ],
  },
];
