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

export {
  buildProbePrompt,
  CurveballSchema,
  DEFAULT_PROBE_MODEL,
  extractCodeIdentifiers,
  formatSlicesWithLineNumbers,
  GEMINI_PROBE_RESPONSE_SCHEMA,
  generateProbes,
  parseProbeGenerationJson,
  ProbeFocusAreaSchema,
  ProbeGenerationSchema,
  ProbeItemSchema,
  stripMarkdownJsonFences,
  verifyProbeGrounding,
  type CodeSliceForProbes,
  type CurveballItem,
  type GenerateProbesInput,
  type GenerateProbesOutput,
  type GroundingCheckResult,
  type ProbeFocusArea,
  type ProbeGenerationResult,
  type ProbeItem,
} from "./probe-generator";

export {
  assertSupportedSttModel,
  buildGeminiTranscribeBody,
  buildOpenAiTranscribeFormData,
  buildSttPrompt,
  bytesToBase64,
  computeTechnicalTermWer,
  DEFAULT_GEMINI_STT_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  DEPRECATED_STT_MODELS,
  EDITABLE_TRANSCRIPT_WINDOW_SEC,
  extractAstVocabularyHints,
  isDeprecatedSttModel,
  MAX_AUDIO_UPLOAD_BYTES,
  transcribeDefenseAudio,
  type SttProvider,
  type TechnicalWerResult,
  type TranscribeDefenseAudioInput,
  type TranscribeDefenseAudioOutput,
} from "./transcriber";

export {
  buildGraderPrompt,
  computeDeterministicGrade,
  DEFAULT_GRADER_MODEL,
  GEMINI_GRADER_RESPONSE_SCHEMA,
  gradeDefenseSession,
  GRADER_TEMPERATURE,
  LlmRawRubricSchema,
  normalizeConceptTag,
  parseAndComputeGrade,
  RubricGradeResultSchema,
  type GradeDefenseInput,
  type GradeDefenseOutput,
  type LlmRawRubric,
  type RubricGradeResult,
} from "./grader";

export {
  createDeterministicFsrsScheduler,
  getDueConceptCards,
  scheduleConceptCard,
  scheduleWeakConcepts,
  scoreToFsrsRating,
  type FsrsConceptCardState,
  type ScheduledConceptCard,
} from "./fsrs-tracker";

export {
  canonicalJsonStringify,
  computeProofKid,
  generateEd25519KeyPair,
  ProofPayloadSchema,
  signProofCard,
  toPublicJwks,
  verifyProofCard,
  type Ed25519Jwk,
  type GeneratedEd25519KeyPair,
  type ProofPayload,
  type ProofVerificationResult,
} from "./crypto";
