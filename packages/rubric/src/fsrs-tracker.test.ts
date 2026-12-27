import { Rating } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import {
  getDueConceptCards,
  scheduleConceptCard,
  scheduleWeakConcepts,
  scoreToFsrsRating,
} from "./fsrs-tracker";

describe("FSRS Spaced-Repetition Weak-Spot Tracker (Day 20)", () => {
  const BASE_NOW = new Date("2026-12-01T00:00:00.000Z");

  it("maps defense scores to exact FSRS ratings (<60 Again, 60-74 Hard, 75-89 Good, 90+ Easy)", () => {
    expect(scoreToFsrsRating(0)).toBe(Rating.Again);
    expect(scoreToFsrsRating(59)).toBe(Rating.Again);
    expect(scoreToFsrsRating(60)).toBe(Rating.Hard);
    expect(scoreToFsrsRating(74)).toBe(Rating.Hard);
    expect(scoreToFsrsRating(75)).toBe(Rating.Good);
    expect(scoreToFsrsRating(89)).toBe(Rating.Good);
    expect(scoreToFsrsRating(90)).toBe(Rating.Easy);
    expect(scoreToFsrsRating(100)).toBe(Rating.Easy);
  });

  it("matches deterministic ts-fsrs v6 reference vectors (low=next day, high=4-8+ days w/ growing stability)", () => {
    const low = scheduleConceptCard("async-race-condition", null, 45, BASE_NOW);
    expect(low.rating).toBe(Rating.Again);
    expect(low.intervalDays).toBe(1); // Next day due!
    expect(low.dueAt.toISOString()).toBe("2026-12-02T00:00:00.000Z");
    expect(low.stability).toBeCloseTo(0.212, 3);
    expect(low.reps).toBe(1);

    const hard = scheduleConceptCard("async-race-condition", null, 68, BASE_NOW);
    expect(hard.rating).toBe(Rating.Hard);
    expect(hard.intervalDays).toBe(2);

    const good = scheduleConceptCard("async-race-condition", null, 82, BASE_NOW);
    expect(good.rating).toBe(Rating.Good);
    expect(good.intervalDays).toBe(3);

    const easy = scheduleConceptCard("async-race-condition", null, 95, BASE_NOW);
    expect(easy.rating).toBe(Rating.Easy);
    expect(easy.intervalDays).toBe(8);
    expect(easy.stability).toBeGreaterThan(good.stability);

    // Second review with Good grows stability and pushes interval into 4-10 day range.
    const secondGood = scheduleConceptCard(
      "async-race-condition",
      good,
      85,
      new Date("2026-12-04T00:00:00.000Z"),
    );
    expect(secondGood.stability).toBeGreaterThan(good.stability);
    expect(secondGood.intervalDays).toBeGreaterThanOrEqual(4);
    expect(secondGood.reps).toBe(2);
  });

  it("normalizes and deduplicates concept tags so 'Null Check' and 'null-check' never duplicate", () => {
    const scheduled = scheduleWeakConcepts(
      ["Null Check", "null-check", "  NULL_CHECK ", "JWT Signature!"],
      [
        {
          conceptTag: "null-check",
          stability: 2.3065,
          difficulty: 2.1181,
          dueAt: new Date("2026-12-04T00:00:00.000Z"),
          reps: 1,
          lapses: 0,
        },
      ],
      85,
      new Date("2026-12-04T00:00:00.000Z"),
    );

    expect(scheduled).toHaveLength(2);
    expect(scheduled.map((c) => c.conceptTag)).toEqual(["null-check", "jwt-signature"]);
    expect(scheduled[0]?.reps).toBe(2); // Updated existing card instead of duplicating!
    expect(scheduled[1]?.reps).toBe(1);
  });

  it("filters and sorts cards due for the 5-min weekly defense", () => {
    const cards = [
      { conceptTag: "later", dueAt: new Date("2026-12-10T00:00:00Z") },
      { conceptTag: "due-second", dueAt: new Date("2026-12-01T00:00:00Z") },
      { conceptTag: "due-first", dueAt: new Date("2026-11-28T00:00:00Z") },
    ];
    const due = getDueConceptCards(cards, BASE_NOW);
    expect(due.map((c) => c.conceptTag)).toEqual(["due-first", "due-second"]);
  });
});
