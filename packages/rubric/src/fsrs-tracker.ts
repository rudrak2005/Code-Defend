import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";
import { normalizeConceptTag } from "./grader";

export interface FsrsConceptCardState {
  conceptTag: string;
  stability: number;
  difficulty: number;
  dueAt: Date;
  reps: number;
  lapses: number;
}

export interface ScheduledConceptCard extends FsrsConceptCardState {
  rating: Grade;
  intervalDays: number;
  isDueNow: boolean;
}

/**
 * Maps a 0..100 defense score to an FSRS rating per Day 20 spec:
 *   < 60  -> Again (next-day review)
 *   60-74 -> Hard
 *   75-89 -> Good
 *   90+   -> Easy
 */
export function scoreToFsrsRating(score: number): Grade {
  const safe = Math.max(0, Math.min(100, Math.round(score)));
  if (safe < 60) return Rating.Again;
  if (safe < 75) return Rating.Hard;
  if (safe < 90) return Rating.Good;
  return Rating.Easy;
}

/**
 * Deterministic FSRS scheduler (no fuzz, day-level intervals matching weekly defense drills).
 */
export function createDeterministicFsrsScheduler() {
  return fsrs({
    enable_fuzz: false,
    enable_short_term: false,
  });
}

function hydrateCard(existing: FsrsConceptCardState | null, now: Date): Card {
  if (!existing || existing.reps <= 0) {
    return createEmptyCard(now);
  }

  const estimatedIntervalDays = Math.max(1, Math.round(existing.stability || 1));
  const estimatedLastReview = new Date(
    Math.min(now.getTime(), existing.dueAt.getTime() - estimatedIntervalDays * 86_400_000),
  );

  return {
    due: existing.dueAt,
    stability: existing.stability,
    difficulty: existing.difficulty,
    scheduled_days: estimatedIntervalDays,
    learning_steps: 0,
    reps: existing.reps,
    lapses: existing.lapses,
    state: State.Review,
    last_review: estimatedLastReview,
  };
}

export function scheduleConceptCard(
  conceptTag: string,
  existing: FsrsConceptCardState | null,
  score: number,
  now: Date = new Date(),
): ScheduledConceptCard {
  const normalizedTag = normalizeConceptTag(conceptTag);
  if (!normalizedTag) {
    throw new Error("Concept tag cannot be empty after normalization.");
  }

  const scheduler = createDeterministicFsrsScheduler();
  const rating = scoreToFsrsRating(score);
  const currentCard = hydrateCard(existing, now);
  const nextCard = scheduler.next(currentCard, now, rating).card;

  const intervalMs = Math.max(0, nextCard.due.getTime() - now.getTime());
  const intervalDays = Math.round((intervalMs / 86_400_000) * 100) / 100;

  return {
    conceptTag: normalizedTag,
    stability: Math.round(nextCard.stability * 10_000) / 10_000,
    difficulty: Math.round(nextCard.difficulty * 10_000) / 10_000,
    dueAt: nextCard.due,
    reps: nextCard.reps,
    lapses: nextCard.lapses,
    rating,
    intervalDays,
    isDueNow: nextCard.due.getTime() <= now.getTime(),
  };
}

/**
 * Deduplicates and normalizes `weakConcepts` (e.g. "Null Check" and "null-check" -> 1 card),
 * then computes deterministic FSRS next intervals for each unique concept.
 */
export function scheduleWeakConcepts(
  weakConcepts: string[],
  existingCards: FsrsConceptCardState[],
  overallScore: number,
  now: Date = new Date(),
): ScheduledConceptCard[] {
  const existingByTag = new Map<string, FsrsConceptCardState>();
  for (const card of existingCards) {
    const key = normalizeConceptTag(card.conceptTag);
    if (key) existingByTag.set(key, { ...card, conceptTag: key });
  }

  const seenTags = new Set<string>();
  const scheduled: ScheduledConceptCard[] = [];

  for (const rawTag of weakConcepts) {
    const normalized = normalizeConceptTag(rawTag);
    if (!normalized || seenTags.has(normalized)) continue;
    seenTags.add(normalized);

    scheduled.push(
      scheduleConceptCard(normalized, existingByTag.get(normalized) ?? null, overallScore, now),
    );
  }

  return scheduled;
}

export function getDueConceptCards<T extends { dueAt: Date }>(
  cards: T[],
  now: Date = new Date(),
): T[] {
  const nowMs = now.getTime();
  return cards
    .filter((card) => card.dueAt.getTime() <= nowMs)
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}
