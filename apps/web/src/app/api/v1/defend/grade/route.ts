import { redactSecrets } from "@codedefend/ast-engine";
import { gradeDefenseSession, type CodeSliceForProbes } from "@codedefend/rubric";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeLlmRequest } from "@/lib/security/api-guard";

export const runtime = "nodejs";

interface GradeRequestBody {
  slices?: Array<{
    filePath?: unknown;
    name?: unknown;
    startLine?: unknown;
    endLine?: unknown;
    code?: unknown;
    complexityScore?: unknown;
  }>;
  primaryTranscript?: unknown;
  primaryMode?: unknown;
  probes?: Array<{
    id?: unknown;
    line_ref?: unknown;
    question?: unknown;
    focus_area?: unknown;
  }>;
  curveballQuestion?: unknown;
  curveballLineRef?: unknown;
  curveballAnswer?: unknown;
  integritySignals?: {
    tabSwitchCount?: unknown;
    pasteCount?: unknown;
  };
  model?: unknown;
}

/**
 * Stateless 4-axis rubric grading endpoint.
 * Zero raw code / zero raw transcript DB persistence or logging.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: GradeRequestBody;
  try {
    body = (await request.json()) as GradeRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.slices) || body.slices.length === 0 || body.slices.length > 5) {
    return NextResponse.json(
      { error: "Between 1 and 5 AST slices are required." },
      { status: 400 },
    );
  }

  if (typeof body.primaryTranscript !== "string" || body.primaryTranscript.trim().length === 0) {
    return NextResponse.json({ error: "primaryTranscript is required." }, { status: 400 });
  }

  if (
    typeof body.curveballQuestion !== "string" ||
    typeof body.curveballLineRef !== "number" ||
    body.curveballLineRef <= 0 ||
    typeof body.curveballAnswer !== "string" ||
    body.curveballAnswer.trim().length === 0
  ) {
    return NextResponse.json(
      { error: "curveballQuestion, curveballLineRef, and curveballAnswer are required." },
      { status: 400 },
    );
  }

  const sanitizedSlices: CodeSliceForProbes[] = [];
  for (const raw of body.slices) {
    if (
      typeof raw.filePath !== "string" ||
      typeof raw.name !== "string" ||
      typeof raw.code !== "string" ||
      typeof raw.startLine !== "number" ||
      typeof raw.endLine !== "number" ||
      raw.startLine <= 0 ||
      raw.endLine < raw.startLine
    ) {
      return NextResponse.json({ error: "Invalid AST slice shape." }, { status: 400 });
    }

    // Defense-in-depth redaction before any outbound LLM call.
    const redaction = redactSecrets(raw.code);
    sanitizedSlices.push({
      filePath: raw.filePath,
      name: raw.name,
      startLine: Math.floor(raw.startLine),
      endLine: Math.floor(raw.endLine),
      code: redaction.redactedCode,
      complexityScore: typeof raw.complexityScore === "number" ? raw.complexityScore : 0,
    });
  }

  // Probes already consumed 1 hosted credit for the session; grading only verifies auth/rate-limit.
  const auth = await authorizeLlmRequest(request, "gemini", { consumeCredit: false });
  if (!auth.ok) {
    return auth.response;
  }
  const apiKey = auth.apiKey;

  const probes = Array.isArray(body.probes)
    ? body.probes
        .filter(
          (p): p is { id: string; line_ref: number; question: string; focus_area?: string } =>
            typeof p.id === "string" &&
            typeof p.line_ref === "number" &&
            typeof p.question === "string",
        )
        .slice(0, 3)
    : undefined;

  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined;

  try {
    const out = await gradeDefenseSession({
      slices: sanitizedSlices,
      primaryTranscript: body.primaryTranscript,
      primaryMode: body.primaryMode === "voice" ? "voice" : "text",
      probes,
      curveballQuestion: body.curveballQuestion,
      curveballLineRef: Math.floor(body.curveballLineRef),
      curveballAnswer: body.curveballAnswer,
      integritySignals: {
        tabSwitchCount:
          typeof body.integritySignals?.tabSwitchCount === "number"
            ? body.integritySignals.tabSwitchCount
            : 0,
        pasteCount:
          typeof body.integritySignals?.pasteCount === "number"
            ? body.integritySignals.pasteCount
            : 0,
      },
      apiKey,
      model,
    });

    return NextResponse.json(
      {
        grade: out.result,
        model: out.model,
        temperature: out.temperature,
        latencyMs: out.latencyMs,
      },
      { status: 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to grade defense session";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
