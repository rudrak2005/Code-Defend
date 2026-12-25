export interface HinglishSttFixture {
  id: string;
  label: string;
  astIdentifiers: string[];
  referenceTranscript: string;
  /** Simulated raw STT output without AST prompt biasing (Indian accent / Hinglish phonetic drift). */
  unbiasedTranscript: string;
  /** Simulated STT output with AST vocabulary prompt biasing (Gemini 3.5 Transcribe / gpt-transcribe). */
  biasedTranscript: string;
}

/**
 * 3 Indian-accented English + Hinglish PR defense fixtures for Day 16 STT accuracy benchmarking.
 * Compares Technical Term WER with vs. without AST identifier prompt biasing (target: WER < 10%).
 */
export const HINGLISH_STT_FIXTURES: HinglishSttFixture[] = [
  {
    id: "01-auth-middleware-hinglish",
    label: "Auth Middleware & Token Verification (Hinglish)",
    astIdentifiers: [
      "verifySessionAuth",
      "fallbackSecret",
      "startsWith",
      "roles",
      "JWT",
      "idempotency",
    ],
    referenceTranscript:
      "Yeh verifySessionAuth function pehle token aur fallbackSecret check karta hai, phir JWT prefix startsWith se validate karke roles loop karta hai aur idempotency maintain karta hai.",
    unbiasedTranscript:
      "Yeh verify session off function pehle token aur fall back secret check karta hai, phir J W T prefix starts with se validate karke rolls loop karta hai aur item potency maintain karta hai.",
    biasedTranscript:
      "Yeh verifySessionAuth function pehle token aur fallbackSecret check karta hai, phir JWT prefix startsWith se validate karke roles loop karta hai aur idempotency maintain karta hai.",
  },
  {
    id: "02-react-effect-cleanup-hinglish",
    label: "React Hook AbortController Cleanup (Hinglish)",
    astIdentifiers: [
      "useEffect",
      "AbortController",
      "fetchPrDiff",
      "setIsLoading",
      "dependency",
      "raceCondition",
    ],
    referenceTranscript:
      "Isme humne useEffect ke andar AbortController use kiya hai taaki agar dependency change ho to purani fetchPrDiff request cancel ho jaye aur raceCondition ya setIsLoading leak na ho.",
    unbiasedTranscript:
      "Isme humne use effect ke andar abort controller use kiya hai taaki agar depend see change ho to purani fetch P R diff request cancel ho jaye aur race condition ya set is loading leak na ho.",
    biasedTranscript:
      "Isme humne useEffect ke andar AbortController use kiya hai taaki agar dependency change ho to purani fetchPrDiff request cancel ho jaye aur raceCondition ya setIsLoading leak na ho.",
  },
  {
    id: "03-prisma-transaction-hinglish",
    label: "Prisma Webhook Idempotency Transaction (Hinglish)",
    astIdentifiers: [
      "Prisma",
      "onConflictDoNothing",
      "webhookDeliveries",
      "deliveryId",
      "trialCredits",
      "rowLevelSecurity",
    ],
    referenceTranscript:
      "Agar GitHub webhook retry aaye to Prisma aur webhookDeliveries table par deliveryId ke saath onConflictDoNothing run hota hai, isse trialCredits double decrement nahi hote aur rowLevelSecurity intact rehta hai.",
    unbiasedTranscript:
      "Agar GitHub webhook retry aaye to prisma aur web hook deliveries table par delivery I D ke saath on conflict do nothing run hota hai, isse trial credits double decrement nahi hote aur row level security intact rehta hai.",
    biasedTranscript:
      "Agar GitHub webhook retry aaye to Prisma aur webhookDeliveries table par deliveryId ke saath onConflictDoNothing run hota hai, isse trialCredits double decrement nahi hote aur rowLevelSecurity intact rehta hai.",
  },
];
