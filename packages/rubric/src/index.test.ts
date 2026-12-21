import { describe, expect, it } from "vitest";
import { computeWeightedScore, RUBRIC_WEIGHTS } from "./index";

describe("@codedefend/rubric", () => {
  it("weights sum to 1.0", () => {
    const total =
      RUBRIC_WEIGHTS.intentAndDataFlow +
      RUBRIC_WEIGHTS.edgeCasesAndFailureModes +
      RUBRIC_WEIGHTS.debuggingCurveball +
      RUBRIC_WEIGHTS.tradeoffsAndSecurity;
    expect(total).toBeCloseTo(1.0, 6);
  });

  it("computes deterministic weighted score", () => {
    expect(
      computeWeightedScore({
        intentAndDataFlow: 80,
        edgeCasesAndFailureModes: 80,
        debuggingCurveball: 80,
        tradeoffsAndSecurity: 80,
      }),
    ).toBe(80);
  });
});
