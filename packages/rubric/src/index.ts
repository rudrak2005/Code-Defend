export const RUBRIC_WEIGHTS = {
  intentAndDataFlow: 0.25,
  edgeCasesAndFailureModes: 0.25,
  debuggingCurveball: 0.3,
  tradeoffsAndSecurity: 0.2,
} as const;

export const PASS_THRESHOLDS = {
  overall: 75,
  curveball: 60,
} as const;

export interface RubricScores {
  intentAndDataFlow: number;
  edgeCasesAndFailureModes: number;
  debuggingCurveball: number;
  tradeoffsAndSecurity: number;
}

export function computeWeightedScore(scores: RubricScores): number {
  const weighted =
    scores.intentAndDataFlow * RUBRIC_WEIGHTS.intentAndDataFlow +
    scores.edgeCasesAndFailureModes * RUBRIC_WEIGHTS.edgeCasesAndFailureModes +
    scores.debuggingCurveball * RUBRIC_WEIGHTS.debuggingCurveball +
    scores.tradeoffsAndSecurity * RUBRIC_WEIGHTS.tradeoffsAndSecurity;
  return Math.round(weighted);
}
